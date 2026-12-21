import type { EntitlementFeatures } from '../contracts/entitlement-features.js';

export type FeaturePath =
  | 'crm.leads'
  | 'crm.companies'
  | 'crm.deals'
  | 'crm.pipelines'
  | 'crm.tasks'
  | 'crm.activities'
  | 'crm.dashboard'
  | 'api.rest'
  | 'api.webhooks'
  | 'api.mcp'
  | 'ai.agents'
  | 'automation.workflows'
  | 'reporting.advanced';

export function hasFeature(features: EntitlementFeatures, feature: FeaturePath): boolean {
  switch (feature) {
    case 'crm.leads':
      return features.crm.leads;

    case 'crm.companies':
      return features.crm.companies;

    case 'crm.deals':
      return features.crm.deals;

    case 'crm.pipelines':
      return features.crm.pipelines;

    case 'crm.tasks':
      return features.crm.tasks;

    case 'crm.activities':
      return features.crm.activities;

    case 'crm.dashboard':
      return features.crm.dashboard;

    case 'api.rest':
      return features.api.rest;

    case 'api.webhooks':
      return features.api.webhooks;

    case 'api.mcp':
      return features.api.mcp;

    case 'ai.agents':
      return features.ai.agents;

    case 'automation.workflows':
      return features.automation.workflows;

    case 'reporting.advanced':
      return features.reporting.advanced;
  }
}
