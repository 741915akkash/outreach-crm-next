import { randomUUID } from 'node:crypto';
import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import type { UpdatePipelineInput } from '../schemas/update-pipeline.schema.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import { createEvent } from '@server/shared/events/factory/event-factory.js';
import { writeOutboxEvent } from '@server/shared/events/outbox/outbox-writer.js';

export async function updatePipeline(context: ExecutionContext, pipelineId: number, input: UpdatePipelineInput) {
  const workspaceId = context.workspace.workspaceId;

  try {
    return await prisma.$transaction(async (tx) => {
      const existingPipeline = await tx.pipeline.findFirst({
        where: {
          id: pipelineId,
          workspaceId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!existingPipeline) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
      }

      const pipelines = await tx.pipeline.updateManyAndReturn({
        where: {
          id: pipelineId,
          workspaceId,
        },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (pipelines.length === 0) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
      }

      const pipeline = pipelines[0];

      const changes: Record<string, unknown> = {};

      if (input.name !== undefined && input.name !== existingPipeline.name) {
        changes.name = input.name;
      }

      if (Object.keys(changes).length > 0) {
        const event = createEvent({
          eventName: EVENT_NAMES.PIPELINE_UPDATED,
          workspaceId,
          entityChanged: {
            type: 'pipeline',
            id: String(pipeline.id),
          },
          actor: context.actor,
          operationId: randomUUID(),
          requestId: context.requestId,
          ...(context.initiatedByUserId ? { triggeredBy: context.initiatedByUserId } : {}),
          payload: {
            id: pipeline.id,
            changes,
          },
        });

        await writeOutboxEvent(tx, event);
      }

      return pipeline;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(ERROR_CODES.CONFLICT, 'A pipeline with this name already exists in this workspace.', 409);
    }

    throw error;
  }
}
