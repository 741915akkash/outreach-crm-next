
import { z } from 'zod';

export const createPipelineStageSchema = z.object({
  name: z.string().trim().min(1).max(255),
  color: z.string().trim().max(50).nullable().optional(),
});

export type CreatePipelineStageInput = z.infer<
  typeof createPipelineStageSchema
>;
