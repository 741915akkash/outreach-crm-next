import { Prisma } from '@server/generated/prisma/client.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { lockPipelineForStageMutation } from './pipeline-lock.js';

export async function deletePipelineStage(workspaceId: string, pipelineId: number, stageId: number) {
  try {
    return await prisma.$transaction(async (tx) => {
      await lockPipelineForStageMutation(tx, pipelineId, workspaceId);

      const stage = await tx.pipelineStage.findFirst({
        where: {
          id: stageId,
          pipelineId,
        },
        select: {
          id: true,
        },
      });

      if (!stage) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline stage not found.', 404);
      }

      const result = await tx.pipelineStage.deleteMany({
        where: {
          id: stageId,
          pipelineId,
        },
      });

      if (result.count === 0) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline stage not found.', 404);
      }

      return {
        id: stageId,
        deleted: true,
      };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'Pipeline stage cannot be deleted because it is associated with existing leads or deals.',
        409,
      );
    }

    throw error;
  }
}
