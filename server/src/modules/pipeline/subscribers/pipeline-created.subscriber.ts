import { prisma } from '@server/shared/db/client.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import type { EventSubscriber } from '@server/shared/events/subscribers/event-subscriber.js';

/**
 * Creates a workspace timeline activity when a pipeline-created event is processed.
 */
export const pipelineCreatedSubscriber: EventSubscriber<typeof EVENT_NAMES.PIPELINE_CREATED> = {
  id: 'pipeline-created-activity',
  eventName: EVENT_NAMES.PIPELINE_CREATED,

  async handler(event) {
    await prisma.activity.createMany({
      data: [
        {
          workspaceId: event.workspaceId,
          createdByType: event.actor.type,
          createdById: event.actor.id,
          type: 'CREATED',
          content: `Pipeline "${event.payload.name}" was created.`,
          sourceEventId: event.eventId,
          metadata: {
            pipelineId: event.payload.id,
            pipelineName: event.payload.name,
            stages: event.payload.stages,
          },
        },
      ],
      skipDuplicates: true,
    });
  },
};
