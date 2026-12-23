import { Prisma } from '@server/generated/prisma/client.js';

import type { ExecutionContext } from '@server/shared/context/execution-context.js';
import type { ListPipelinesQuery } from '../schemas/list-pipelines.schema.js';

import { prisma } from '@server/shared/db/client.js';

export async function listPipelines(context: ExecutionContext, query: ListPipelinesQuery) {
  const { page, limit, search, sortBy, sortOrder } = query;

  const where: Prisma.PipelineWhereInput = {
    workspaceId: context.workspace.workspaceId,

    ...(search
      ? {
          name: {
            contains: search,
            mode: 'insensitive',
          },
        }
      : {}),
  };

  const orderBy: Prisma.PipelineOrderByWithRelationInput[] = [{ [sortBy]: sortOrder }, { id: 'asc' }];

  const skip = (page - 1) * limit;

  const [pipelines, total] = await prisma.$transaction([
    prisma.pipeline.findMany({
      where,
      skip,
      take: limit,
      orderBy,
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
        _count: {
          select: {
            leads: true,
            deals: true,
          },
        },
      },
    }),
    prisma.pipeline.count({ where }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    data: pipelines,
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
