import { prisma } from '@server/shared/db/client.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import type { EventSubscriber } from '@server/shared/events/subscribers/event-subscriber.js';

/**
 * Creates a workspace timeline activity when a pipeline-updated event is processed.
 */
export const pipelineUpdatedSubscriber: EventSubscriber<typeof EVENT_NAMES.PIPELINE_UPDATED> = {
  id: 'pipeline-updated-activity',
  eventName: EVENT_NAMES.PIPELINE_UPDATED,

  async handler(event) {
    await prisma.activity.createMany({
      data: [
        {
          workspaceId: event.workspaceId,
          createdByType: event.actor.type,
          createdById: event.actor.id,
          type: 'UPDATED',
          content: `Pipeline "${event.payload.changes.name ?? 'Pipeline'}" was updated.`,
          sourceEventId: event.eventId,
          metadata: {
            pipelineId: event.payload.id,
            changes: event.payload.changes,
          },
        },
      ],
      skipDuplicates: true,
    });
  },
};
