import { z } from 'zod';
import { createCompanySchema } from '@server/modules/company/schemas/create-company.schema';

const frontendWebsiteSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string' && value.trim() === '') {
      return null;
    }

    return value;
  },
  z
    .url({
      protocol: /^https?$/,
      error: 'Enter a valid website URL starting with http:// or https://.',
    })
    .nullable()
    .optional(),
);

export const createCompanyFrontendSchema = createCompanySchema.extend({
  name: z.string().trim().min(1, 'Company name is required.').max(255, 'Company name must be at most 255 characters.'),
  website: frontendWebsiteSchema,
});

export type CreateCompanyFrontendInput = z.infer<typeof createCompanyFrontendSchema>;
