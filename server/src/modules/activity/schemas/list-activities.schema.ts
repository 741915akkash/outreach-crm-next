import { z } from 'zod';

const optionalDate = z.preprocess(
  (value) => (value === undefined || value === '' ? undefined : value),
  z.iso.datetime({ offset: true }).optional(),
);

export const listActivitiesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),

    search: z.string().trim().max(200).optional(),

    type: z
      .enum([
        'NOTE',
        'EMAIL',
        'CALL',
        'MEETING',
        'LINKEDIN',
        'SEQUENCE_ASSIGNED',
        'SEQUENCE_UNASSIGNED',
        'SEQUENCE_STEP_COMPLETED',
        'CREATED',
        'UPDATED',
        'DELETED',
        'STAGE_CHANGED',
        'COMPLETED',
      ])
      .optional(),

    createdFrom: optionalDate,
    createdTo: optionalDate,

    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .superRefine((query, ctx) => {
    if (query.createdFrom && query.createdTo && new Date(query.createdFrom) > new Date(query.createdTo)) {
      ctx.addIssue({
        code: 'custom',
        path: ['createdTo'],
        message: 'createdTo must be later than or equal to createdFrom.',
      });
    }
  });

export type ListActivitiesQuery = z.infer<typeof listActivitiesQuerySchema>;
