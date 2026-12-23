import { Prisma } from '@server/generated/prisma/client.js';

import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

export async function lockPipelineForStageMutation(
  tx: Prisma.TransactionClient,
  pipelineId: number,
  workspaceId: string,
) {
  const pipelines = await tx.$queryRaw<{ id: number }[]>`
    SELECT id
    FROM pipelines
    WHERE id = ${pipelineId}
      AND workspace_id = ${workspaceId}
    FOR UPDATE
  `;

  if (pipelines.length === 0) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Pipeline not found.', 404);
  }
}
