import { Router } from 'express';

import { authenticate } from '@server/shared/middleware/authenticate.js';
import { workspaceContext } from '@server/shared/middleware/workspace-context.js';

import { getDashboard } from './services/get-dashboard.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(workspaceContext);

// GET /api/v1/workspaces/:workspaceId/dashboard
router.get('/', async (_req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const dashboard = await getDashboard(context);

    res.status(200).json({
      data: dashboard,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
