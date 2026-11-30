import { z } from 'zod';

const pipelineStageInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  color: z.string().trim().max(50).nullable().optional(),
});

export const createPipelineSchema = z
  .object({
    name: z.string().trim().min(1).max(255),

    stages: z.array(pipelineStageInputSchema).min(1).max(50),
  })
  .superRefine((input, ctx) => {
    const names = input.stages.map((stage) => stage.name.toLowerCase());

    if (new Set(names).size !== names.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['stages'],
        message: 'Stage names must be unique within a pipeline.',
      });
    }
  });

export type CreatePipelineInput = z.infer<typeof createPipelineSchema>;
