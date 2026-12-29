import { prisma } from '@server/shared/db/client.js';
import { EVENT_NAMES } from '@server/shared/events/contracts/event-types.js';
import type { EventSubscriber } from '@server/shared/events/subscribers/event-subscriber.js';

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  website: 'Website',
  industry: 'Industry',
  address: 'Address',
  city: 'City',
  state: 'State',
  country: 'Country',
};

export const companyUpdatedSubscriber: EventSubscriber<typeof EVENT_NAMES.COMPANY_UPDATED> = {
  id: 'company-updated-activity',
  eventName: EVENT_NAMES.COMPANY_UPDATED,

  async handler(event) {
    await prisma.$transaction(async (tx) => {
      const company = await tx.company.findFirst({
        where: {
          id: event.payload.id,
          workspaceId: event.workspaceId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      const entityName = company?.name ?? event.payload.changes.name ?? 'Company';

      const changes = Object.entries(event.payload.changes).map(([field, newValue]) => ({
        field,
        label: FIELD_LABELS[field] ?? field,
        oldValue: event.payload.previous[field as keyof typeof event.payload.previous] ?? null,
        newValue: newValue ?? null,
      }));

      await tx.activity.createMany({
        data: [
          {
            workspaceId: event.workspaceId,
            createdByType: event.actor.type,
            createdById: event.actor.id,
            type: 'UPDATED',
            content: `Company "${entityName}" was updated.`,
            sourceEventId: event.eventId,
            metadata: {
              entity: {
                type: 'COMPANY',
                id: event.payload.id,
                name: entityName,
              },
              changes,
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

      if (company) {
        await tx.activityCompany.createMany({
          data: [
            {
              workspaceId: event.workspaceId,
              activityId: activity.id,
              companyId: company.id,
            },
          ],
          skipDuplicates: true,
        });
      }
    });
  },
};
