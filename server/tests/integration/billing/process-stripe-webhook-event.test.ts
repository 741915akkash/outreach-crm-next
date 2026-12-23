// server/tests/integration/billing/process-stripe-webhook-event.test.ts

import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { retrieveStripeSubscription } = vi.hoisted(() => ({
  retrieveStripeSubscription: vi.fn(),
}));

vi.mock('@server/shared/billing/stripe-client.js', () => ({
  getStripeClient: () => ({
    subscriptions: {
      retrieve: retrieveStripeSubscription,
    },
  }),
}));

import { Prisma } from '@server/generated/prisma/client.js';

import { getTestOrganizationId } from '../../setup/test-organization.js';

import { prisma } from '@server/shared/db/client.js';
import { processStripeWebhookEvent } from '@server/shared/billing/services/process-stripe-webhook-event.js';

const now = new Date('2026-11-30T10:00:00.000Z');

const features = {
  crm: {
    leads: true,
    companies: true,
    deals: true,
    pipelines: true,
    tasks: true,
    activities: true,
    dashboard: true,
  },
  api: {
    rest: true,
    webhooks: true,
    mcp: true,
  },
  ai: { agents: true },
  automation: { workflows: true },
  reporting: { advanced: true },
};

const limits = {
  workspaces: 10,
  membersPerWorkspace: 10,
  leadsPerWorkspace: 1000,
  companiesPerWorkspace: 1000,
  dealsPerWorkspace: 1000,
  pipelinesPerWorkspace: 10,
  apiRequestsPerMonth: 10000,
};

interface TestFixture {
  organizationId: string;
  planId: string;
  priceId: string;
  customerId: string;
  providerCustomerId: string;
  createdCustomer: boolean;
  providerPriceId: string;
  stripeSubscriptionId: string;
  stripeEventId: string;
  webhookEventIds: string[];
}

describe('Process Stripe Webhook Event Integration', () => {
  let fixture: TestFixture | undefined;

  beforeAll(async () => {
    const databases = await prisma.$queryRaw<{ databaseName: string }[]>`
      SELECT current_database() AS "databaseName"
    `;

    if (databases[0]?.databaseName !== 'outreach_crm_test') {
      throw new Error(`Unsafe database connection: expected outreach_crm_test, got ${databases[0]?.databaseName}`);
    }
  });

  beforeEach(async () => {
    const organizationId = await getTestOrganizationId();

    fixture = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM organizations
        WHERE id = ${organizationId}
        FOR UPDATE
      `;

      const organization = await tx.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { currentBillingSubscriptionId: true },
      });

      if (organization.currentBillingSubscriptionId) {
        throw new Error('Shared test organization already has a current billing subscription.');
      }

      const plan = await tx.subscriptionPlan.create({
        data: {
          code: `VITEST_${randomUUID()}`,
          name: 'Stripe Webhook Integration Test Plan',
          features,
          limits,
        },
      });

      const providerPriceId = `price_${randomUUID()}`;

      const price = await tx.subscriptionPlanPrice.create({
        data: {
          subscriptionPlanId: plan.id,
          provider: 'STRIPE',
          providerPriceId,
          interval: 'MONTH',
          unitAmount: 1000,
          currency: 'usd',
        },
      });

      const existingCustomer = await tx.billingCustomer.findFirst({
        where: {
          organizationId,
          provider: 'STRIPE',
        },
      });

      const providerCustomerId = existingCustomer?.providerCustomerId ?? `customer_${randomUUID()}`;

      const customer =
        existingCustomer ??
        (await tx.billingCustomer.create({
          data: {
            organizationId,
            provider: 'STRIPE',
            providerCustomerId,
          },
        }));

      return {
        organizationId,
        planId: plan.id,
        priceId: price.id,
        customerId: customer.id,
        providerCustomerId,
        createdCustomer: existingCustomer === null,
        providerPriceId,
        stripeSubscriptionId: `sub_${randomUUID()}`,
        stripeEventId: `evt_${randomUUID()}`,
        webhookEventIds: [],
      };
    });

    retrieveStripeSubscription.mockReset();
  });

  afterEach(async () => {
    if (!fixture) return;

    const currentFixture = fixture;

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM organizations
        WHERE id = ${currentFixture.organizationId}
        FOR UPDATE
      `;

      if (currentFixture.webhookEventIds.length > 0) {
        await tx.stripeWebhookEvent.deleteMany({
          where: {
            stripeEventId: {
              in: currentFixture.webhookEventIds,
            },
          },
        });
      }

      const testSubscriptions = await tx.billingSubscription.findMany({
        where: {
          provider: 'STRIPE',
          providerSubscriptionId: currentFixture.stripeSubscriptionId,
        },
        select: {
          id: true,
        },
      });

      const testSubscriptionIds = testSubscriptions.map((subscription) => subscription.id);

      if (testSubscriptionIds.length > 0) {
        await tx.organization.updateMany({
          where: {
            id: currentFixture.organizationId,
            currentBillingSubscriptionId: {
              in: testSubscriptionIds,
            },
          },
          data: {
            currentBillingSubscriptionId: null,
          },
        });
      }

      await tx.billingSubscription.deleteMany({
        where: {
          provider: 'STRIPE',
          providerSubscriptionId: currentFixture.stripeSubscriptionId,
        },
      });

      if (currentFixture.createdCustomer) {
        await tx.billingCustomer.deleteMany({
          where: {
            id: currentFixture.customerId,
          },
        });
      }

      await tx.subscriptionPlanPrice.delete({
        where: {
          id: currentFixture.priceId,
        },
      });

      await tx.subscriptionPlan.delete({
        where: {
          id: currentFixture.planId,
        },
      });
    });

    fixture = undefined;
  });

  function createStripeSubscription(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    if (!fixture) {
      throw new Error('Test fixture was not initialized.');
    }

    const periodStart = Math.floor(new Date('2026-11-01T10:00:00.000Z').getTime() / 1000);

    const periodEnd = Math.floor(new Date('2026-12-01T10:00:00.000Z').getTime() / 1000);

    return {
      id: fixture.stripeSubscriptionId,
      object: 'subscription',
      customer: fixture.providerCustomerId,
      status: 'active',
      created: periodStart,
      cancel_at_period_end: false,
      cancel_at: null,
      canceled_at: null,
      ended_at: null,
      trial_start: null,
      trial_end: null,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      items: {
        object: 'list',
        data: [
          {
            id: `si_${randomUUID()}`,
            object: 'subscription_item',
            current_period_start: periodStart,
            current_period_end: periodEnd,
            price: {
              id: fixture.providerPriceId,
              object: 'price',
              unit_amount: 1000,
              currency: 'usd',
              recurring: {
                interval: 'month',
                interval_count: 1,
              },
            },
          },
        ],
      },
      ...overrides,
    };
  }

  async function createWebhookEvent(
    eventType: string,
    stripeSubscription: Record<string, unknown>,
    status: 'RECEIVED' | 'FAILED' = 'RECEIVED',
    eventId?: string,
    eventCreatedAt: number = Math.floor(now.getTime() / 1000),
  ) {
    if (!fixture) {
      throw new Error('Test fixture was not initialized.');
    }

    const resolvedEventId =
      eventId ?? (fixture.webhookEventIds.length === 0 ? fixture.stripeEventId : `evt_${randomUUID()}`);

    fixture.webhookEventIds.push(resolvedEventId);

    retrieveStripeSubscription.mockResolvedValue(stripeSubscription as never);

    return prisma.stripeWebhookEvent.create({
      data: {
        stripeEventId: resolvedEventId,
        type: eventType,
        status,
        payload: {
          id: resolvedEventId,
          object: 'event',
          type: eventType,
          created: eventCreatedAt,
          livemode: false,
          pending_webhooks: 1,
          request: null,
          data: {
            object: stripeSubscription,
          },
        } as Prisma.InputJsonValue,
      },
    });
  }

  async function getPersistedSubscription() {
    if (!fixture) {
      throw new Error('Test fixture was not initialized.');
    }

    return prisma.billingSubscription.findUnique({
      where: {
        provider_providerSubscriptionId: {
          provider: 'STRIPE',
          providerSubscriptionId: fixture.stripeSubscriptionId,
        },
      },
    });
  }

  async function getWebhookEvent() {
    if (!fixture) {
      throw new Error('Test fixture was not initialized.');
    }

    return prisma.stripeWebhookEvent.findUniqueOrThrow({
      where: {
        stripeEventId: fixture.stripeEventId,
      },
    });
  }

  // 1. Subscription creation

  it('creates a subscription and sets the organization current subscription pointer', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const stripeSubscription = createStripeSubscription();

    await createWebhookEvent('customer.subscription.created', stripeSubscription);

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const subscription = await getPersistedSubscription();

    const organization = await prisma.organization.findUniqueOrThrow({
      where: {
        id: fixture.organizationId,
      },
    });

    const event = await getWebhookEvent();

    expect(subscription).not.toBeNull();

    expect(subscription).toMatchObject({
      organizationId: fixture.organizationId,
      billingCustomerId: fixture.customerId,
      subscriptionPlanId: fixture.planId,
      subscriptionPlanPriceId: fixture.priceId,
      provider: 'STRIPE',
      providerSubscriptionId: fixture.stripeSubscriptionId,
      status: 'ACTIVE',
      unitAmount: 1000,
      currency: 'USD',
      interval: 'MONTH',
    });

    expect(organization.currentBillingSubscriptionId).toBe(subscription?.id);

    expect(event.status).toBe('PROCESSED');
    expect(event.attempts).toBe(1);
    expect(event.processedAt).not.toBeNull();
    expect(event.lastError).toBeNull();
  });

  // 2. Subscription update

  it('updates an existing subscription instead of creating a duplicate', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    await createWebhookEvent('customer.subscription.created', createStripeSubscription());

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const initialSubscription = await getPersistedSubscription();

    expect(initialSubscription).not.toBeNull();

    const updateEvent = await createWebhookEvent(
      'customer.subscription.updated',
      createStripeSubscription({
        status: 'past_due',
        cancel_at_period_end: true,
      }),
    );

    await processStripeWebhookEvent({
      stripeEventId: updateEvent.stripeEventId,
    });

    const updatedSubscription = await getPersistedSubscription();

    const subscriptionCount = await prisma.billingSubscription.count({
      where: {
        provider: 'STRIPE',
        providerSubscriptionId: fixture.stripeSubscriptionId,
      },
    });

    expect(updatedSubscription?.id).toBe(initialSubscription?.id);
    expect(updatedSubscription?.status).toBe('PAST_DUE');
    expect(updatedSubscription?.cancelAtPeriodEnd).toBe(true);
    expect(subscriptionCount).toBe(1);
  });

  // 3. Subscription cancellation

  it('marks a subscription canceled and clears the organization current subscription pointer', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    await createWebhookEvent('customer.subscription.created', createStripeSubscription());

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const initialSubscription = await getPersistedSubscription();

    expect(initialSubscription).not.toBeNull();

    const canceledAt = Math.floor(now.getTime() / 1000);

    const cancellationEvent = await createWebhookEvent(
      'customer.subscription.deleted',
      createStripeSubscription({
        status: 'canceled',
        canceled_at: canceledAt,
        ended_at: canceledAt,
      }),
    );

    await processStripeWebhookEvent({
      stripeEventId: cancellationEvent.stripeEventId,
    });

    const subscription = await getPersistedSubscription();

    const organization = await prisma.organization.findUniqueOrThrow({
      where: {
        id: fixture.organizationId,
      },
    });

    expect(subscription?.id).toBe(initialSubscription?.id);
    expect(subscription?.status).toBe('CANCELED');
    expect(subscription?.canceledAt).toEqual(new Date(canceledAt * 1000));
    expect(organization.currentBillingSubscriptionId).toBeNull();
  });

  // 4. Concurrent processing

  it('processes a webhook event concurrently without duplicate subscription records or claims', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    await createWebhookEvent('customer.subscription.created', createStripeSubscription());

    const results = await Promise.allSettled([
      processStripeWebhookEvent({
        stripeEventId: fixture.stripeEventId,
      }),
      processStripeWebhookEvent({
        stripeEventId: fixture.stripeEventId,
      }),
    ]);

    const successful = results.filter((result) => result.status === 'fulfilled');

    const failed = results.filter((result) => result.status === 'rejected');

    expect(successful.length).toBeGreaterThanOrEqual(1);
    expect(failed.length).toBeLessThanOrEqual(1);

    if (failed[0]?.status === 'rejected') {
      expect(failed[0].reason).toBeInstanceOf(Error);
      expect((failed[0].reason as Error).message).toContain('already being processed');
    }

    const event = await getWebhookEvent();
    const subscription = await getPersistedSubscription();

    const subscriptionCount = await prisma.billingSubscription.count({
      where: {
        provider: 'STRIPE',
        providerSubscriptionId: fixture.stripeSubscriptionId,
      },
    });

    expect(event.status).toBe('PROCESSED');
    expect(event.attempts).toBe(1);
    expect(subscription).not.toBeNull();
    expect(subscriptionCount).toBe(1);
  });

  // 5. Stale processing recovery

  it('reclaims a stale PROCESSING event and processes it successfully', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const webhookEvent = await createWebhookEvent('customer.subscription.created', createStripeSubscription());

    const staleLockedAt = new Date(Date.now() - 6 * 60 * 1000);

    await prisma.stripeWebhookEvent.update({
      where: {
        stripeEventId: fixture.stripeEventId,
      },
      data: {
        status: 'PROCESSING',
        attempts: 1,
        lockedAt: staleLockedAt,
        lockToken: 'stale-processing-token',
      },
    });

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const event = await getWebhookEvent();
    const subscription = await getPersistedSubscription();

    expect(event.status).toBe('PROCESSED');
    expect(event.attempts).toBe(2);
    expect(event.lockedAt).toBeNull();
    expect(event.lockToken).toBeNull();
    expect(event.processedAt).not.toBeNull();
    expect(event.lastError).toBeNull();

    expect(subscription).not.toBeNull();
  });

  // 6. Processing ownership fencing

  it('does not finalize an event when processing ownership is lost', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    await createWebhookEvent('customer.updated', {
      id: `cus_${randomUUID()}`,
      object: 'customer',
    });

    const replacementToken = 'replacement-processing-token';

    const originalUpdateMany = prisma.stripeWebhookEvent.updateMany.bind(prisma.stripeWebhookEvent);

    let updateManyCallCount = 0;

    const updateManySpy = vi.spyOn(prisma.stripeWebhookEvent, 'updateMany').mockImplementation((args) => {
      return originalUpdateMany(args).then(async (result) => {
        updateManyCallCount++;

        // Simulate another worker taking ownership after this attempt claims.
        if (updateManyCallCount === 1) {
          await prisma.stripeWebhookEvent.update({
            where: {
              stripeEventId: fixture!.stripeEventId,
            },
            data: {
              lockToken: replacementToken,
            },
          });
        }

        return result;
      }) as ReturnType<typeof originalUpdateMany>;
    });

    try {
      await expect(
        processStripeWebhookEvent({
          stripeEventId: fixture.stripeEventId,
        }),
      ).rejects.toThrow('Stripe webhook processing ownership lost');
    } finally {
      updateManySpy.mockRestore();
    }

    const event = await getWebhookEvent();

    // The old attempt must not overwrite the new owner's state.
    expect(event.status).toBe('PROCESSING');
    expect(event.lockToken).toBe(replacementToken);
    expect(event.lockedAt).not.toBeNull();
    expect(event.attempts).toBe(1);
    expect(event.lastError).toBeNull();
    expect(event.processedAt).toBeNull();
  });

  // 7. Failed event retry

  it('retries a FAILED event successfully after the underlying issue is corrected', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const invalidSubscription = createStripeSubscription({
      customer: `customer_missing_${randomUUID()}`,
    });

    await createWebhookEvent('customer.subscription.created', invalidSubscription);

    await expect(
      processStripeWebhookEvent({
        stripeEventId: fixture.stripeEventId,
      }),
    ).rejects.toThrow('Billing customer not found');

    const failedEvent = await getWebhookEvent();

    expect(failedEvent.status).toBe('FAILED');
    expect(failedEvent.attempts).toBe(1);
    expect(failedEvent.lastError).toContain('Billing customer not found');

    // Correct the event payload to reference the valid test customer.
    await prisma.stripeWebhookEvent.update({
      where: {
        stripeEventId: fixture.stripeEventId,
      },
      data: {
        payload: {
          id: fixture.stripeEventId,
          object: 'event',
          type: 'customer.subscription.created',
          created: Math.floor(now.getTime() / 1000),
          livemode: false,
          pending_webhooks: 1,
          request: null,
          data: {
            object: createStripeSubscription(),
          },
        } as Prisma.InputJsonValue,
      },
    });

    retrieveStripeSubscription.mockResolvedValue(createStripeSubscription() as never);

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const retriedEvent = await getWebhookEvent();
    const subscription = await getPersistedSubscription();

    expect(retriedEvent.status).toBe('PROCESSED');
    expect(retriedEvent.attempts).toBe(2);
    expect(retriedEvent.lastError).toBeNull();
    expect(retriedEvent.lockToken).toBeNull();
    expect(retriedEvent.lockedAt).toBeNull();

    expect(subscription).not.toBeNull();
  });

  it('ignores an older subscription event after a newer event has been processed', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const baseEventCreatedAt = Math.floor(now.getTime() / 1000);
    const newerEventCreatedAt = baseEventCreatedAt + 20;
    const olderEventCreatedAt = baseEventCreatedAt + 10;

    // Create the initial subscription.
    await createWebhookEvent(
      'customer.subscription.created',
      createStripeSubscription(),
      'RECEIVED',
      undefined,
      baseEventCreatedAt,
    );

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    // Process the newer event first.
    const newerEvent = await createWebhookEvent(
      'customer.subscription.updated',
      createStripeSubscription({
        status: 'active',
        cancel_at_period_end: false,
      }),
      'RECEIVED',
      undefined,
      newerEventCreatedAt,
    );

    await processStripeWebhookEvent({
      stripeEventId: newerEvent.stripeEventId,
    });

    // Now deliver an older event that would change the subscription to PAST_DUE.
    const olderEvent = await createWebhookEvent(
      'customer.subscription.updated',
      createStripeSubscription({
        status: 'past_due',
        cancel_at_period_end: true,
      }),
      'RECEIVED',
      undefined,
      olderEventCreatedAt,
    );

    await processStripeWebhookEvent({
      stripeEventId: olderEvent.stripeEventId,
    });

    const subscription = await getPersistedSubscription();

    expect(subscription).not.toBeNull();

    // The older event must not overwrite the newer state.
    expect(subscription?.status).toBe('ACTIVE');
    expect(subscription?.cancelAtPeriodEnd).toBe(false);
    expect(subscription?.lastStripeEventCreatedAt).toBe(BigInt(newerEventCreatedAt));
  });

  it('syncs an existing subscription when its plan and price are inactive', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    // Create and process the initial subscription.
    await createWebhookEvent('customer.subscription.created', createStripeSubscription());

    await processStripeWebhookEvent({
      stripeEventId: fixture.stripeEventId,
    });

    const initialSubscription = await getPersistedSubscription();

    expect(initialSubscription).not.toBeNull();
    expect(initialSubscription?.status).toBe('ACTIVE');

    // Deactivate the plan and price after the subscription already exists.
    await prisma.$transaction([
      prisma.subscriptionPlanPrice.update({
        where: {
          id: fixture.priceId,
        },
        data: {
          isActive: false,
        },
      }),

      prisma.subscriptionPlan.update({
        where: {
          id: fixture.planId,
        },
        data: {
          isActive: false,
        },
      }),
    ]);

    // Stripe sends an update for the existing subscription.
    const updateEvent = await createWebhookEvent(
      'customer.subscription.updated',
      createStripeSubscription({
        status: 'past_due',
        cancel_at_period_end: true,
      }),
    );

    await processStripeWebhookEvent({
      stripeEventId: updateEvent.stripeEventId,
    });

    const updatedSubscription = await getPersistedSubscription();
    const persistedEvent = await prisma.stripeWebhookEvent.findUniqueOrThrow({
      where: {
        stripeEventId: updateEvent.stripeEventId,
      },
    });

    // Existing subscription must sync despite inactive plan and price.
    expect(updatedSubscription?.id).toBe(initialSubscription?.id);
    expect(updatedSubscription?.status).toBe('PAST_DUE');
    expect(updatedSubscription?.cancelAtPeriodEnd).toBe(true);

    expect(persistedEvent.status).toBe('PROCESSED');
    expect(persistedEvent.lastError).toBeNull();
  });
});
