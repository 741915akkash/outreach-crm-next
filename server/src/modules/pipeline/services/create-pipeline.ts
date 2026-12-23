import { randomUUID } from 'node:crypto';
import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import type { CreatePipelineInput } from '../schemas/create-pipeline.schema.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import { createEvent } from '@server/shared/events/factory/event-factory.js';
import { writeOutboxEvent } from '@server/shared/events/outbox/outbox-writer.js';

import { resolveEntitlements } from '@server/shared/entitlements/resolver/entitlement-resolver.js';
import { lockWorkspaceForEntitlementCheck } from '@server/shared/entitlements/locks/entitlement-lock.js';
import { checkWorkspaceLimit } from '@server/shared/entitlements/guards/limit-enforcement.js';
import { assertFeatureEnabled } from '@server/shared/entitlements/guards/feature-enforcement.js';

export async function createPipeline(context: ExecutionContext, input: CreatePipelineInput) {
  const workspaceId = context.workspace.workspaceId;
  const organizationId = context.workspace.organizationId;

  const entitlements = await resolveEntitlements(organizationId);
assertFeatureEnabled(entitlements, 'crm.pipelines');

  try {
    return await prisma.$transaction(async (tx) => {
      await lockWorkspaceForEntitlementCheck(tx, workspaceId);

      await checkWorkspaceLimit({
        tx,
        workspaceId,
        entitlements,
        limit: 'pipelinesPerWorkspace',
      });

      const pipeline = await tx.pipeline.create({
        data: {
          workspaceId,
          name: input.name,
          stages: {
            create: input.stages.map((stage, index) => ({
              name: stage.name,
              color: stage.color ?? null,
              position: index,
            })),
          },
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
        },
      });

      const event = createEvent({
        eventName: EVENT_NAMES.PIPELINE_CREATED,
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
          stages: pipeline.stages,
          createdAt: pipeline.createdAt.toISOString(),
          updatedAt: pipeline.updatedAt.toISOString(),
        },
      });

      await writeOutboxEvent(tx, event);

      return pipeline;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'A pipeline with this name or duplicate stage data already exists.',
        409,
      );
    }

    throw error;
  }
}
