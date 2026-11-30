import { Router } from 'express';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { authenticate } from '@server/shared/middleware/authenticate.js';
import { workspaceContext } from '@server/shared/middleware/workspace-context.js';

import { pipelineParamsSchema } from './schemas/pipeline-params.schema.js';
import { pipelineStageParamsSchema } from './schemas/pipeline-stage-params.schema.js';
import { listPipelinesSchema } from './schemas/list-pipelines.schema.js';
import { createPipelineSchema } from './schemas/create-pipeline.schema.js';
import { updatePipelineSchema } from './schemas/update-pipeline.schema.js';
import { createPipelineStageSchema } from './schemas/create-pipeline-stage.schema.js';
import { updatePipelineStageSchema } from './schemas/update-pipeline-stage.schema.js';

import { listPipelines } from './services/list-pipelines.js';
import { createPipeline } from './services/create-pipeline.js';
import { getPipeline } from './services/get-pipeline.js';
import { updatePipeline } from './services/update-pipeline.js';
import { deletePipeline } from './services/delete-pipeline.js';

import { createPipelineStage } from './services/create-pipeline-stage.js';
import { updatePipelineStage } from './services/update-pipeline-stage.js';
import { deletePipelineStage } from './services/delete-pipeline-stage.js';

const router = Router({ mergeParams: true });

// All pipeline routes require authentication and workspace membership.
router.use(authenticate);
router.use(workspaceContext);

// GET /api/v1/workspaces/:workspaceId/pipelines
router.get('/', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedQuery = listPipelinesSchema.safeParse(req.query);

    if (!parsedQuery.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline query parameters.', 400);
    }

    const result = await listPipelines(context, parsedQuery.data);

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/workspaces/:workspaceId/pipelines
router.post('/', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedBody = createPipelineSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline data.', 400);
    }

    const pipeline = await createPipeline(context, parsedBody.data);

    res.status(201).json({
      data: pipeline,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/v1/workspaces/:workspaceId/pipelines/:pipelineId
router.get('/:pipelineId', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline ID.', 400);
    }

    const { pipelineId } = parsedParams.data;

    const pipeline = await getPipeline(context, pipelineId);

    res.status(200).json({
      data: pipeline,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/workspaces/:workspaceId/pipelines/:pipelineId
router.patch('/:pipelineId', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline ID.', 400);
    }

    const parsedBody = updatePipelineSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline data.', 400);
    }

    const pipeline = await updatePipeline(context, parsedParams.data.pipelineId, parsedBody.data);

    res.status(200).json({
      data: pipeline,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/workspaces/:workspaceId/pipelines/:pipelineId
router.delete('/:pipelineId', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline ID.', 400);
    }

    const result = await deletePipeline(context, parsedParams.data.pipelineId);

    res.status(200).json({
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/v1/workspaces/:workspaceId/pipelines/:pipelineId/stages
router.post('/:pipelineId/stages', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline ID.', 400);
    }

    const parsedBody = createPipelineStageSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline stage data.', 400);
    }

    const stage = await createPipelineStage(context, parsedParams.data.pipelineId, parsedBody.data);

    res.status(201).json({
      data: stage,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/v1/workspaces/:workspaceId/pipelines/:pipelineId/stages/:stageId
router.patch('/:pipelineId/stages/:stageId', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineStageParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline or stage ID.', 400);
    }

    const parsedBody = updatePipelineStageSchema.safeParse(req.body);

    if (!parsedBody.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline stage data.', 400);
    }

    const { pipelineId, stageId } = parsedParams.data;

    const stage = await updatePipelineStage(context.workspace.workspaceId, pipelineId, stageId, parsedBody.data);

    res.status(200).json({
      data: stage,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/v1/workspaces/:workspaceId/pipelines/:pipelineId/stages/:stageId
router.delete('/:pipelineId/stages/:stageId', async (req, res, next) => {
  try {
    const context = res.locals.executionContext;

    const parsedParams = pipelineStageParamsSchema.safeParse(req.params);

    if (!parsedParams.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid pipeline or stage ID.', 400);
    }

    const { pipelineId, stageId } = parsedParams.data;

    const result = await deletePipelineStage(context.workspace.workspaceId, pipelineId, stageId);

    res.status(200).json({
      data: result,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
