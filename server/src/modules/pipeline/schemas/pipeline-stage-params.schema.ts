import { z } from 'zod';

const positiveInt = z
  .string()
  .regex(/^[1-9]\d*$/, 'Must be a positive integer.')
  .transform(Number)
  .refine(Number.isSafeInteger, 'Value is too large.');

export const pipelineStageParamsSchema = z.object({
  pipelineId: positiveInt,
  stageId: positiveInt,
});

export type PipelineStageParams = z.infer<typeof pipelineStageParamsSchema>;
