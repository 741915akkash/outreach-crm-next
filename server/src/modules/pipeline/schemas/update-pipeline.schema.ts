import { z } from 'zod';

export const updatePipelineSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one field must be provided.',
  });

export type UpdatePipelineInput = z.infer<typeof updatePipelineSchema>;
