import { z } from 'zod';

const positiveInt = z
  .string()
  .regex(/^[1-9]\d*$/, 'Must be a positive integer.')
  .transform(Number)
  .refine(Number.isSafeInteger, 'Value is too large.');

export const pipelineParamsSchema = z.object({
  pipelineId: positiveInt,
});

export type PipelineParams = z.infer<typeof pipelineParamsSchema>;
