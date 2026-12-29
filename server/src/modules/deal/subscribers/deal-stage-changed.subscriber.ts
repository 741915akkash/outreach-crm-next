import { prisma } from '@server/shared/db/client.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import type { EventSubscriber } from '@server/shared/events/subscribers/event-subscriber.js';

/**
 * Creates a deal timeline activity when a deal changes pipeline stage.
 */
export const dealStageChangedSubscriber: EventSubscriber<typeof EVENT_NAMES.DEAL_STAGE_CHANGED> = {
  id: 'deal-stage-changed-activity',
  eventName: EVENT_NAMES.DEAL_STAGE_CHANGED,

  async handler(event) {
    await prisma.$transaction(async (tx) => {
      const deal = await tx.deal.findFirst({
        where: {
          id: event.payload.id,
          workspaceId: event.workspaceId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      const stages = await tx.pipelineStage.findMany({
        where: {
          id: {
            in: [event.payload.previousStageId, event.payload.newStageId],
          },
        },
        select: {
          id: true,
          name: true,
        },
      });

      const previousStage = stages.find((stage) => stage.id === event.payload.previousStageId);

      const newStage = stages.find((stage) => stage.id === event.payload.newStageId);

      const previousStageName = previousStage?.name ?? String(event.payload.previousStageId);
      const newStageName = newStage?.name ?? String(event.payload.newStageId);
      const entityName = deal?.name ?? 'Deal';

      await tx.activity.createMany({
        data: [
          {
            workspaceId: event.workspaceId,
            createdByType: event.actor.type,
            createdById: event.actor.id,
            type: 'STAGE_CHANGED',
            content:
              previousStage && newStage
                ? `Deal moved from "${previousStage.name}" to "${newStage.name}".`
                : 'Deal stage was changed.',
            sourceEventId: event.eventId,
            metadata: {
              entity: {
                type: 'DEAL',
                id: event.payload.id,
                name: entityName,
              },
              changes: [
                {
                  field: 'stageId',
                  label: 'Stage',
                  oldValue: previousStageName,
                  newValue: newStageName,
                },
              ],
            },
          },
        ],
        skipDuplicates: true,
      });

      const activity = await tx.activity.findUnique({
        where: {
          sourceEventId: event.eventId,
        },
        select: {
          id: true,
        },
      });

      if (!activity) {
        throw new Error(`Could not find activity for event "${event.eventId}".`);
      }

      if (deal) {
        await tx.activityDeal.createMany({
          data: [
            {
              workspaceId: event.workspaceId,
              activityId: activity.id,
              dealId: deal.id,
            },
          ],
          skipDuplicates: true,
        });
      }
    });
  },
};
