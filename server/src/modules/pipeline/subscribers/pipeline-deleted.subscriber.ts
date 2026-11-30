import { prisma } from '@server/shared/db/client.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import type { EventSubscriber } from '@server/shared/events/subscribers/event-subscriber.js';

/**
 * Creates a workspace timeline activity when a pipeline-deleted event is processed.
 */
export const pipelineDeletedSubscriber: EventSubscriber<typeof EVENT_NAMES.PIPELINE_DELETED> = {
  id: 'pipeline-deleted-activity',
  eventName: EVENT_NAMES.PIPELINE_DELETED,

  async handler(event) {
    await prisma.activity.createMany({
      data: [
        {
          workspaceId: event.workspaceId,
          createdByType: event.actor.type,
          createdById: event.actor.id,
          type: 'DELETED',
          content: `Pipeline "${event.payload.name}" was deleted.`,
          sourceEventId: event.eventId,
          metadata: {
            pipelineId: event.payload.id,
            pipelineName: event.payload.name,
          },
        },
      ],
      skipDuplicates: true,
    });
  },
};
