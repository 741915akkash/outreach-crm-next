export type DeploymentEdition = 'community' | 'cloud';

const configuredEdition = process.env.CRM_EDITION ?? 'cloud';

if (configuredEdition !== 'community' && configuredEdition !== 'cloud') {
  throw new Error(
    `Invalid CRM_EDITION "${configuredEdition}". Expected "community" or "cloud".`,
  );
}

export const deploymentEdition: DeploymentEdition = configuredEdition;
export const isCommunityEdition = deploymentEdition === 'community';
