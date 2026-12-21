import { z } from 'zod';

export const updatePipelineStageSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    color: z.string().trim().max(50).nullable().optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one field must be provided.',
  });

export type UpdatePipelineStageInput = z.infer<typeof updatePipelineStageSchema>;
