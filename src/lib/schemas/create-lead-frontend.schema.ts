import { z } from 'zod';
import { createLeadSchema } from '@server/modules/lead/schemas/create-lead.schema';

const frontendEmailSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string' && value.trim() === '') {
      return undefined;
    }

    return value;
  },
  z
    .string()
    .trim()
    .max(255, 'Email must be at most 255 characters.')
    .regex(/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/, 'Enter a valid email address.')
    .optional(),
);

const frontendPhoneSchema = z.preprocess(
  (value) => {
    if (typeof value === 'string' && value.trim() === '') {
      return null;
    }

    return value;
  },
  z
    .string()
    .trim()
    .max(255, 'Phone number must be at most 255 characters.')
    .regex(/^\+?[0-9]{10}$/, 'Enter a 10 digit valid phone number using digits only.')
    .nullable()
    .optional(),
);

export const createLeadFrontendSchema = createLeadSchema.extend({
  email: frontendEmailSchema,
  phone: frontendPhoneSchema,
});

export type CreateLeadFrontendInput = z.infer<typeof createLeadFrontendSchema>;
