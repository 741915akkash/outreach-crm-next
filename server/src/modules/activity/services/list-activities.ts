import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import type { ListActivitiesQuery } from '../schemas/list-activities.schema.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

export async function listActivities(context: ExecutionContext, query: ListActivitiesQuery) {
  if (context.actor.type !== 'USER') {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'Only workspace users can access activities.', 403);
  }

  const { page, limit, search, type, createdFrom, createdTo, sortOrder } = query;

  const workspaceId = context.workspace.workspaceId;
  const userId = context.actor.id;

  const where: Prisma.ActivityWhereInput = {
    workspaceId,

    ...(search
      ? {
          OR: [
            { content: { contains: search, mode: 'insensitive' } },
            {
              leads: {
                some: {
                  lead: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            },
            {
              companies: {
                some: {
                  company: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            },
            {
              deals: {
                some: {
                  deal: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            },
            {
              tasks: {
                some: {
                  task: { title: { contains: search, mode: 'insensitive' } },
                },
              },
            },
          ],
        }
      : {}),

    ...(type ? { type } : {}),

    ...(createdFrom || createdTo
      ? {
          createdAt: {
            ...(createdFrom ? { gte: new Date(createdFrom) } : {}),
            ...(createdTo ? { lte: new Date(createdTo) } : {}),
          },
        }
      : {}),

    // Do not expose activities containing inaccessible private task data.
    ...(context.workspace.role !== 'OWNER'
      ? {
          NOT: {
            tasks: {
              some: {
                task: {
                  is: {
                    visibility: 'PRIVATE',
                    createdById: { not: userId },
                    assignedToId: { not: userId },
                  },
                },
              },
            },
          },
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [activities, total] = await prisma.$transaction([
    prisma.activity.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ createdAt: sortOrder }, { id: sortOrder }],
      select: {
        id: true,
        type: true,
        content: true,
        metadata: true,
        createdByType: true,
        createdById: true,
        createdAt: true,

        leads: {
          select: {
            lead: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },

        companies: {
          select: {
            company: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },

        deals: {
          select: {
            deal: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },

        tasks: {
          select: {
            task: {
              select: {
                id: true,
                title: true,
              },
            },
          },
        },
      },
    }),

    prisma.activity.count({ where }),
  ]);

  // Resolve user names in one query, preserving historical activity names
  // even when the actor is no longer a workspace member.
  const userIds = [
    ...new Set(
      activities.filter((activity) => activity.createdByType === 'USER').map((activity) => activity.createdById),
    ),
  ];

  const users = userIds.length
    ? await prisma.user.findMany({
        where: {
          id: { in: userIds },
        },
        select: {
          id: true,
          name: true,
        },
      })
    : [];

  const userNames = new Map(users.map((user) => [user.id, user.name]));

  const totalPages = Math.ceil(total / limit);

  return {
    data: activities.map((activity) => ({
      id: activity.id,
      type: activity.type,
      content: activity.content,
      metadata: activity.metadata,
      createdByType: activity.createdByType,
      createdById: activity.createdById,
      createdByName: activity.createdByType === 'USER' ? (userNames.get(activity.createdById) ?? null) : null,
      createdAt: activity.createdAt,

      relationships: {
        leads: activity.leads.map(({ lead }) => lead),
        companies: activity.companies.map(({ company }) => company),
        deals: activity.deals.map(({ deal }) => deal),
        tasks: activity.tasks.map(({ task }) => task),
      },
    })),

    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasPreviousPage: page > 1,
      hasNextPage: page < totalPages,
    },
  };
}
