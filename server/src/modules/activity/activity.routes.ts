import { Router } from 'express';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { authenticate } from '@server/shared/middleware/authenticate.js';
import { workspaceContext } from '@server/shared/middleware/workspace-context.js';

import { listActivitiesQuerySchema } from './schemas/list-activities.schema.js';
import { listActivities } from './services/list-activities.js';

const router = Router({ mergeParams: true });

router.use(authenticate);
router.use(workspaceContext);

// GET /api/v1/workspaces/:workspaceId/activities
router.get('/', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedQuery = listActivitiesQuerySchema.safeParse(req.query);

    if (!parsedQuery.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid activity query parameters.', 400);
    }

    const result = await listActivities(context, parsedQuery.data);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
