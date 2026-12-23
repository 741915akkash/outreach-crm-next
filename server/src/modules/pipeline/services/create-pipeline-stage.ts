import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import type { CreatePipelineStageInput } from '../schemas/create-pipeline-stage.schema.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { lockPipelineForStageMutation } from './pipeline-lock.js';

export async function createPipelineStage(
  context: ExecutionContext,
  pipelineId: number,
  input: CreatePipelineStageInput,
) {
  const workspaceId = context.workspace.workspaceId;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockPipelineForStageMutation(tx, pipelineId, workspaceId);

      const lastStage = await tx.pipelineStage.findFirst({
        where: { pipelineId },
        orderBy: { position: 'desc' },
        select: { position: true },
      });

      const position = lastStage ? lastStage.position + 1 : 0;

      return tx.pipelineStage.create({
        data: {
          pipelineId,
          name: input.name,
          color: input.color ?? null,
          position,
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
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'A stage with this name or position already exists in this pipeline.',
        409,
      );
    }

    throw error;
  }
}
