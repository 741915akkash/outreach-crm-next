import { Router } from 'express';
import { z } from 'zod';

import { authenticate } from '@server/shared/middleware/authenticate.js';

import { createBillingCustomer } from '@server/shared/billing/services/create-billing-customer.js';
import { getBillingCustomer } from '@server/shared/billing/services/get-billing-customer.js';
import { listBillingPlans } from '@server/shared/billing/services/list-billing-plans.js';
import { createCheckoutSession } from '@server/shared/billing/services/create-checkout-session.js';
import { changeSubscriptionPlan } from '@server/shared/subscription/services/change-subscription-plan.js';
import { cancelSubscription } from '@server/shared/subscription/services/cancel-subscription.js';
import { getSubscription } from '@server/shared/subscription/services/get-subscription.js';

const createCheckoutSessionSchema = z.object({
  subscriptionPlanPriceId: z.string().min(1),
});

const router = Router();

router.use(authenticate);

// GET /api/v1/billing/plans
router.get('/plans', async (_req, res, next) => {
  try {
    const result = await listBillingPlans();

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/billing/organizations/:organizationId/customer
router.get('/organizations/:organizationId/customer', async (req, res, next) => {
  try {
    const organizationId = req.params.organizationId;
    const userId = res.locals.authContext.actor.id;

    const customer = await getBillingCustomer({
      organizationId,
      userId,
    });

    res.status(200).json({ data: customer });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/billing/organizations/:organizationId/customer
router.post('/organizations/:organizationId/customer', async (req, res, next) => {
  try {
    const organizationId = req.params.organizationId;
    const userId = res.locals.authContext.actor.id;

    const customer = await createBillingCustomer({
      organizationId,
      userId,
    });

    res.status(200).json({ data: customer });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/billing/organizations/:organizationId/checkout-sessions
router.post('/organizations/:organizationId/checkout-sessions', async (req, res, next) => {
  try {
    const { subscriptionPlanPriceId } = createCheckoutSessionSchema.parse(req.body);

    const organizationId = req.params.organizationId;
    const userId = res.locals.authContext.actor.id;
    const requestId = res.locals.requestId;

    const result = await createCheckoutSession({
      organizationId,
      userId,
      subscriptionPlanPriceId,
      requestId,
    });

    res.status(200).json({ data: result });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/billing/organizations/:organizationId/subscription
router.get('/organizations/:organizationId/subscription', async (req, res, next) => {
  try {
    const result = await getSubscription({
      organizationId: req.params.organizationId,
      userId: res.locals.authContext.actor.id,
    });

    res.status(200).json({ data: result });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/billing/organizations/:organizationId/subscription/plan
router.patch('/organizations/:organizationId/subscription/plan', async (req, res, next) => {
  try {
    const bodySchema = z.object({
      subscriptionPlanPriceId: z.string().min(1),
    });

    const { subscriptionPlanPriceId } = bodySchema.parse(req.body);

    const result = await changeSubscriptionPlan({
      organizationId: req.params.organizationId,
      userId: res.locals.authContext.actor.id,
      subscriptionPlanPriceId,
    });

    res.status(200).json({ data: result });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/billing/organizations/:organizationId/subscription/cancel
router.post('/organizations/:organizationId/subscription/cancel', async (req, res, next) => {
  try {
    const result = await cancelSubscription({
      organizationId: req.params.organizationId,
      userId: res.locals.authContext.actor.id,
    });

    res.status(200).json({ data: result });
  } catch (error) {
    next(error);
  }
});

export default router;
