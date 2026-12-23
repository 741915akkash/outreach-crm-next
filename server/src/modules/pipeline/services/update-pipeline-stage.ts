import { Prisma } from '@server/generated/prisma/client.js';

import type { UpdatePipelineStageInput } from '../schemas/update-pipeline-stage.schema.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { lockPipelineForStageMutation } from './pipeline-lock.js';

export async function updatePipelineStage(
  workspaceId: string,
  pipelineId: number,
  stageId: number,
  input: UpdatePipelineStageInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      await lockPipelineForStageMutation(tx, pipelineId, workspaceId);

      const stages = await tx.pipelineStage.findMany({
        where: { pipelineId },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          position: true,
          color: true,
        },
      });

      const existingStage = stages.find((stage) => stage.id === stageId);

      if (!existingStage) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline stage not found.', 404);
      }

      if (input.position !== undefined) {
        if (input.position >= stages.length) {
          throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Position must be between 0 and ${stages.length - 1}.`, 400);
        }

        const reorderedStages = stages.filter((stage) => stage.id !== stageId);

        reorderedStages.splice(input.position, 0, existingStage);

        // Phase 1: Move all stages to unique temporary positions.
        const maxPosition = Math.max(...stages.map((stage) => stage.position));
        const temporaryPositionStart = maxPosition + 1;

        for (const [index, stage] of reorderedStages.entries()) {
          await tx.pipelineStage.updateMany({
            where: {
              id: stage.id,
              pipelineId,
            },
            data: {
              position: temporaryPositionStart + index,
            },
          });
        }

        // Phase 2: Assign the final contiguous positions.
        for (const [index, stage] of reorderedStages.entries()) {
          await tx.pipelineStage.updateMany({
            where: {
              id: stage.id,
              pipelineId,
            },
            data: {
              position: index,
            },
          });
        }
      }

      const updatedStages = await tx.pipelineStage.updateManyAndReturn({
        where: {
          id: stageId,
          pipelineId,
        },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
        },
        select: {
          id: true,
          pipelineId: true,
          name: true,
          position: true,
          color: true,
          createdAt: true,
        },
      });

      if (updatedStages.length === 0) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline stage not found.', 404);
      }

      return updatedStages[0];
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(ERROR_CODES.CONFLICT, 'A stage with this name already exists in this pipeline.', 409);
    }

    throw error;
  }
}
