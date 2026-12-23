import { randomUUID } from 'node:crypto';
import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import { createEvent } from '@server/shared/events/factory/event-factory.js';
import { writeOutboxEvent } from '@server/shared/events/outbox/outbox-writer.js';
import { lockWorkspaceForEntitlementCheck } from '@server/shared/entitlements/locks/entitlement-lock.js';

export async function deletePipeline(context: ExecutionContext, pipelineId: number) {
  const workspaceId = context.workspace.workspaceId;

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize quota-consuming and quota-releasing operations.
      await lockWorkspaceForEntitlementCheck(tx, workspaceId);

      const pipeline = await tx.pipeline.findFirst({
        where: {
          id: pipelineId,
          workspaceId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!pipeline) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
      }

      const result = await tx.pipeline.deleteMany({
        where: {
          id: pipelineId,
          workspaceId,
        },
      });

      if (result.count === 0) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
      }

      const event = createEvent({
        eventName: EVENT_NAMES.PIPELINE_DELETED,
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
          name: pipeline.name,
        },
      });

      await writeOutboxEvent(tx, event);

      return {
        id: pipelineId,
        deleted: true,
      };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'Pipeline cannot be deleted because it is associated with existing leads or deals.',
        409,
      );
    }

    throw error;
  }
}
