import { z } from 'zod';

export const entitlementFeaturesSchema = z
  .object({
    crm: z
      .object({
        leads: z.boolean(),
        companies: z.boolean(),
        deals: z.boolean(),
        pipelines: z.boolean(),
        tasks: z.boolean(),
        activities: z.boolean(),
        dashboard: z.boolean(),
      })
      .strict(),

    api: z
      .object({
        rest: z.boolean(),
        webhooks: z.boolean(),
        mcp: z.boolean(),
      })
      .strict(),

    ai: z
      .object({
        agents: z.boolean(),
      })
      .strict(),

    automation: z
      .object({
        workflows: z.boolean(),
      })
      .strict(),

    reporting: z
      .object({
        advanced: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const entitlementLimitsSchema = z
  .object({
    workspaces: z.number().int().nonnegative(),
    membersPerWorkspace: z.number().int().nonnegative(),
    leadsPerWorkspace: z.number().int().nonnegative(),
    companiesPerWorkspace: z.number().int().nonnegative(),
    dealsPerWorkspace: z.number().int().nonnegative(),
    pipelinesPerWorkspace: z.number().int().nonnegative(),
    apiRequestsPerMonth: z.number().int().nonnegative(),
  })
  .strict();

export const planEntitlementsSchema = z
  .object({
    features: entitlementFeaturesSchema,
    limits: entitlementLimitsSchema,
  })
  .strict();

export type EntitlementFeatures = z.infer<typeof entitlementFeaturesSchema>;

export type EntitlementLimits = z.infer<typeof entitlementLimitsSchema>;

export type PlanEntitlements = z.infer<typeof planEntitlementsSchema>;
