import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';

import { prisma } from '@server/shared/db/client.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

export async function getDashboard(context: ExecutionContext) {
  if (context.actor.type !== 'USER') {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'Only workspace users can access the dashboard.', 403);
  }

  const workspaceId = context.workspace.workspaceId;
  const userId = context.actor.id;

  const now = new Date();

  // UTC calendar month boundaries.
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const startOfNextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  // Match the visibility rules used by the task module.
  const taskVisibilityFilter: Prisma.TaskWhereInput =
    context.workspace.role === 'OWNER'
      ? {}
      : {
          OR: [{ visibility: 'EVERYONE' }, { createdById: userId }, { assignedToId: userId }],
        };

  const taskBaseWhere: Prisma.TaskWhereInput = {
    workspaceId,
    AND: [taskVisibilityFilter],
  };

  const [
    totalLeads,
    totalDeals,
    pipelineValueByCurrency,
    completedTasks,
    overdueTasks,
    upcomingTasks,
    pipelineStages,
    stageDealGroups,
    recentActivities,
  ] = await Promise.all([
    prisma.lead.count({
      where: { workspaceId },
    }),

    prisma.deal.count({
      where: { workspaceId },
    }),

    prisma.deal.groupBy({
      by: ['currency'],
      where: {
        workspaceId,
        value: { not: null },
      },
      _sum: {
        value: true,
      },
      _count: {
        _all: true,
      },
    }),

    prisma.task.count({
      where: {
        ...taskBaseWhere,
        status: 'DONE',
        completedAt: {
          gte: startOfMonth,
          lt: startOfNextMonth,
        },
      },
    }),

    prisma.task.count({
      where: {
        ...taskBaseWhere,
        status: { not: 'DONE' },
        dueDate: { lt: now },
      },
    }),

    prisma.task.findMany({
      where: {
        ...taskBaseWhere,
        status: { not: 'DONE' },
        dueDate: { gte: now },
      },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 5,
      select: {
        id: true,
        title: true,
        status: true,
        priority: true,
        dueDate: true,
        lead: {
          select: {
            id: true,
            name: true,
          },
        },
        deal: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    }),

    prisma.pipelineStage.findMany({
      where: {
        pipeline: {
          workspaceId,
        },
      },
      orderBy: [{ pipelineId: 'asc' }, { position: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        color: true,
        position: true,
        pipeline: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    }),

    prisma.deal.groupBy({
      by: ['stageId', 'currency'],
      where: { workspaceId },
      _count: {
        _all: true,
      },
      _sum: {
        value: true,
      },
    }),

    prisma.activity.findMany({
      where: {
        workspaceId,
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
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: {
        id: true,
        type: true,
        content: true,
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
  ]);

  // Preserve currency boundaries. Never combine amounts in different currencies.
  const pipelineValue = pipelineValueByCurrency.map((item) => ({
    currency: item.currency ?? 'UNSPECIFIED',
    amount: item._sum.value?.toString() ?? '0',
    dealCount: item._count._all,
  }));

  // Index deal aggregates by stage so stages without deals are also returned.
  const stageAggregates = new Map<
    number,
    {
      dealCount: number;
      valueByCurrency: Map<string, Prisma.Decimal>;
    }
  >();

  for (const item of stageDealGroups) {
    const existing = stageAggregates.get(item.stageId) ?? {
      dealCount: 0,
      valueByCurrency: new Map<string, Prisma.Decimal>(),
    };

    existing.dealCount += item._count._all;

    if (item._sum.value !== null) {
      const currency = item.currency ?? 'UNSPECIFIED';
      const current = existing.valueByCurrency.get(currency) ?? new Prisma.Decimal(0);

      existing.valueByCurrency.set(currency, current.add(item._sum.value));
    }

    stageAggregates.set(item.stageId, existing);
  }

  const pipelineOverview = pipelineStages.map((stage) => {
    const aggregate = stageAggregates.get(stage.id);

    return {
      id: stage.id,
      name: stage.name,
      color: stage.color,
      position: stage.position,
      pipeline: stage.pipeline,
      dealCount: aggregate?.dealCount ?? 0,
      valueByCurrency: Array.from(aggregate?.valueByCurrency.entries() ?? []).map(([currency, amount]) => ({
        currency,
        amount: amount.toString(),
      })),
    };
  });

  return {
    generatedAt: now.toISOString(),

    metrics: {
      totalLeads,
      totalDeals,
      pipelineValue,
      completedTasksThisMonth: completedTasks,
    },

    tasks: {
      overdueCount: overdueTasks,
      upcoming: upcomingTasks,
    },

    pipeline: pipelineOverview,

    recentActivities,
  };
}
