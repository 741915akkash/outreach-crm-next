import { z } from 'zod';

const positiveInt = z
  .string()
  .regex(/^[1-9]\d*$/, 'Select a valid option.')
  .refine((value) => Number.isSafeInteger(Number(value)), 'The selected value is too large.');

const optionalPositiveInt = z.preprocess(
  (value) => (value === '' || value === undefined ? undefined : value),
  positiveInt.optional(),
);

const optionalMoney = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .regex(
      /^(?=.*[1-9])(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/,
      'Enter an amount greater than zero with up to 2 decimal places.',
    )
    .nullable()
    .optional(),
);

const optionalCurrency = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Enter a valid 3-letter currency code.')
    .nullable()
    .optional(),
);

const optionalDate = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.iso.datetime({ offset: true }).nullable().optional(),
);

const optionalDescription = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string().trim().nullable().optional(),
);

const optionalIdArray = z.array(positiveInt).optional();

export const createDealFrontendSchema = z
  .object({
    name: z.string().trim().min(1, 'Deal name is required.').max(255, 'Deal name cannot exceed 255 characters.'),
    pipelineId: positiveInt,
    stageId: positiveInt,
    companyId: optionalPositiveInt,
    value: optionalMoney,
    currency: optionalCurrency,
    expectedCloseDate: optionalDate,
    description: optionalDescription,
    leadIds: optionalIdArray,
    primaryLeadIds: optionalIdArray,
  })
  .superRefine((data, ctx) => {
    if (data.leadIds && new Set(data.leadIds).size !== data.leadIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['leadIds'],
        message: 'Duplicate leads are not allowed.',
      });
    }

    if (data.primaryLeadIds && new Set(data.primaryLeadIds).size !== data.primaryLeadIds.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['primaryLeadIds'],
        message: 'Duplicate primary leads are not allowed.',
      });
    }

    if (data.primaryLeadIds?.some((id) => !data.leadIds?.includes(id))) {
      ctx.addIssue({
        code: 'custom',
        path: ['primaryLeadIds'],
        message: 'The primary contact must be one of the selected leads.',
      });
    }
  });
