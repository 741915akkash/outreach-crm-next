import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { getTestOrganizationId } from '../../setup/test-organization.js';

import { prisma } from '@server/shared/db/client.js';
import { reserveApiUsage } from '@server/shared/entitlements/api-usage/reserve-api-usage.js';
import { finalizeApiUsageReservation } from '@server/shared/entitlements/api-usage/finalize-api-usage-reservation.js';
import { releaseApiUsageReservation } from '@server/shared/entitlements/api-usage/release-api-usage-reservation.js';
import { getUsagePeriod } from '@server/shared/entitlements/usage/usage-period.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

const now = new Date('2026-11-30T10:00:00.000Z');
const apiLimit = 10;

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
  apiRequestsPerMonth: apiLimit,
};

interface TestFixture {
  organizationId: string;
  planId: string;
  priceId: string;
  customerId: string;
  customerCreated: boolean;
  subscriptionId: string;
  bucketId: string;
}

describe('API Usage Reservation Integration', () => {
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
          name: 'API Usage Integration Test Plan',
          features,
          limits,
        },
      });

      const price = await tx.subscriptionPlanPrice.create({
        data: {
          subscriptionPlanId: plan.id,
          provider: 'STRIPE',
          providerPriceId: `price_${randomUUID()}`,
          interval: 'MONTH',
          unitAmount: 0,
          currency: 'usd',
        },
      });

      const existingCustomer = await tx.billingCustomer.findUnique({
        where: {
          organizationId_provider: {
            organizationId,
            provider: 'STRIPE',
          },
        },
      });

      const customer =
        existingCustomer ??
        (await tx.billingCustomer.create({
          data: {
            organizationId,
            provider: 'STRIPE',
            providerCustomerId: `customer_${randomUUID()}`,
          },
        }));

      const customerCreated = existingCustomer === null;

      const startedAt = new Date('2026-11-01T10:00:00.000Z');

      const { periodStart, periodEnd } = getUsagePeriod({
        anchorDate: startedAt,
        now,
      });

      const subscription = await tx.billingSubscription.create({
        data: {
          organizationId,
          billingCustomerId: customer.id,
          subscriptionPlanId: plan.id,
          subscriptionPlanPriceId: price.id,
          provider: 'STRIPE',
          providerSubscriptionId: `subscription_${randomUUID()}`,
          status: 'ACTIVE',
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          unitAmount: 0,
          currency: 'usd',
          interval: 'MONTH',
          startedAt,
        },
      });

      await tx.organization.update({
        where: { id: organizationId },
        data: {
          currentBillingSubscriptionId: subscription.id,
        },
      });

      const bucket = await tx.apiUsageBucket.create({
        data: {
          organizationId,
          periodStart,
          periodEnd,
          committedRequests: 9,
          reservedRequests: 0,
        },
      });

      return {
        organizationId,
        planId: plan.id,
        priceId: price.id,
        customerId: customer.id,
        customerCreated,
        subscriptionId: subscription.id,
        bucketId: bucket.id,
      };
    });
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

      await tx.apiUsageReservation.deleteMany({
        where: { bucketId: currentFixture.bucketId },
      });

      await tx.apiUsageBucket.delete({
        where: { id: currentFixture.bucketId },
      });

      await tx.organization.update({
        where: { id: currentFixture.organizationId },
        data: { currentBillingSubscriptionId: null },
      });

      await tx.billingSubscription.delete({
        where: { id: currentFixture.subscriptionId },
      });

      if (currentFixture.customerCreated) {
        await tx.billingCustomer.delete({
          where: { id: currentFixture.customerId },
        });
      }

      await tx.subscriptionPlanPrice.delete({
        where: { id: currentFixture.priceId },
      });

      await tx.subscriptionPlan.delete({
        where: { id: currentFixture.planId },
      });
    });

    fixture = undefined;
  });

  async function createReservation() {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const result = await reserveApiUsage({
      organizationId: fixture.organizationId,
      requestId: randomUUID(),
      now,
    });

    return result.reservation;
  }

  async function getBucket() {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    return prisma.apiUsageBucket.findUniqueOrThrow({
      where: { id: fixture.bucketId },
    });
  }

  // 1. Concurrent reservations

  it('allows only one concurrent reservation when one API request remains', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const results = await Promise.allSettled([
      reserveApiUsage({
        organizationId: fixture.organizationId,
        requestId: randomUUID(),
        now,
      }),
      reserveApiUsage({
        organizationId: fixture.organizationId,
        requestId: randomUUID(),
        now,
      }),
    ]);

    const successful = results.filter((result) => result.status === 'fulfilled');

    const failed = results.filter((result) => result.status === 'rejected');

    expect(successful).toHaveLength(1);
    expect(failed).toHaveLength(1);

    const rejected = failed[0];

    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toMatchObject({
        code: ERROR_CODES.RATE_LIMITED,
        status: 429,
      });
    }

    const bucket = await getBucket();

    expect(bucket.committedRequests).toBe(9);
    expect(bucket.reservedRequests).toBe(1);
    expect(bucket.committedRequests + bucket.reservedRequests).toBe(apiLimit);

    const reservations = await prisma.apiUsageReservation.findMany({
      where: { bucketId: fixture.bucketId },
    });

    expect(reservations).toHaveLength(1);
    expect(reservations[0]?.status).toBe('RESERVED');
  });

  // 2. Reservation finalization

  it('commits a reservation and moves usage from reserved to committed', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const reservation = await createReservation();

    await finalizeApiUsageReservation({
      organizationId: fixture.organizationId,
      requestId: reservation.requestId,
      now,
    });

    const persistedReservation = await prisma.apiUsageReservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });

    expect(persistedReservation.status).toBe('COMMITTED');
    expect(persistedReservation.finalizedAt).toEqual(now);

    const bucket = await getBucket();

    expect(bucket.committedRequests).toBe(10);
    expect(bucket.reservedRequests).toBe(0);
  });

  // 3. Reservation release

  it('releases a reservation without increasing committed usage', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const reservation = await createReservation();

    await releaseApiUsageReservation({
      organizationId: fixture.organizationId,
      requestId: reservation.requestId,
      now,
    });

    const persistedReservation = await prisma.apiUsageReservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });

    expect(persistedReservation.status).toBe('RELEASED');
    expect(persistedReservation.finalizedAt).toEqual(now);

    const bucket = await getBucket();

    expect(bucket.committedRequests).toBe(9);
    expect(bucket.reservedRequests).toBe(0);
  });

  // 4. Concurrent finalization and release

  it('allows only one concurrent finalization or release of the same reservation', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const reservation = await createReservation();

    const results = await Promise.allSettled([
      finalizeApiUsageReservation({
        organizationId: fixture.organizationId,
        requestId: reservation.requestId,
        now,
      }),
      releaseApiUsageReservation({
        organizationId: fixture.organizationId,
        requestId: reservation.requestId,
        now,
      }),
    ]);

    const successful = results.filter((result) => result.status === 'fulfilled');

    const failed = results.filter((result) => result.status === 'rejected');

    expect(successful).toHaveLength(1);
    expect(failed).toHaveLength(1);

    const rejected = failed[0];

    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toMatchObject({
        code: ERROR_CODES.CONFLICT,
      });
    }

    const persistedReservation = await prisma.apiUsageReservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });

    const bucket = await getBucket();

    expect(['COMMITTED', 'RELEASED']).toContain(persistedReservation.status);

    expect(bucket.reservedRequests).toBe(0);

    if (persistedReservation.status === 'COMMITTED') {
      expect(bucket.committedRequests).toBe(10);
    } else {
      expect(bucket.committedRequests).toBe(9);
    }
  });

  // 5. Transaction rollback and counter integrity

  it('rolls back reservation finalization when the bucket counter update fails', async () => {
    if (!fixture) throw new Error('Test fixture was not initialized.');

    const reservation = await createReservation();

    // Simulate an inconsistent counter so the conditional bucket update fails.
    await prisma.apiUsageBucket.update({
      where: { id: fixture.bucketId },
      data: { reservedRequests: 0 },
    });

    await expect(
      finalizeApiUsageReservation({
        organizationId: fixture.organizationId,
        requestId: reservation.requestId,
        now,
      }),
    ).rejects.toBeDefined();

    // The reservation update must have rolled back with the failed transaction.
    const persistedReservation = await prisma.apiUsageReservation.findUniqueOrThrow({
      where: { id: reservation.id },
    });

    expect(persistedReservation.status).toBe('RESERVED');
    expect(persistedReservation.finalizedAt).toBeNull();

    const bucket = await getBucket();

    expect(bucket.committedRequests).toBe(9);
    expect(bucket.reservedRequests).toBe(0);
  });
});
