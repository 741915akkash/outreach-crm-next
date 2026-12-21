import type { ExecutionContext } from '@server/shared/context/execution-context.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

export async function getPipeline(context: ExecutionContext, pipelineId: number) {
  const pipeline = await prisma.pipeline.findFirst({
    where: {
      id: pipelineId,
      workspaceId: context.workspace.workspaceId,
    },
    select: {
      id: true,
      name: true,
      createdAt: true,
      updatedAt: true,
      stages: {
        orderBy: {
          position: 'asc',
        },
        select: {
          id: true,
          name: true,
          position: true,
          color: true,
          createdAt: true,
        },
      },
      _count: {
        select: {
          leads: true,
          deals: true,
        },
      },
    },
  });

  if (!pipeline) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
  }

  return pipeline;
}
