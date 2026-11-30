import 'dotenv/config';

import { prisma } from '../server/src/shared/db/client.js';

const subscriptionPlans = [
  {
    code: 'FREE',
    name: 'Free',
    description: 'For individuals getting started with CRM.',
    features: {
      crm: {
        contacts: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: {
        rest: true,
        webhooks: false,
        mcp: false,
      },
      ai: {
        agents: false,
      },
      automation: {
        workflows: false,
      },
      reporting: {
        advanced: false,
      },
    },
    limits: {
      workspaces: 1,
      membersPerWorkspace: 2,
      contactsPerWorkspace: 500,
      companiesPerWorkspace: 100,
      dealsPerWorkspace: 100,
      pipelinesPerWorkspace: 1,
      apiRequestsPerMonth: 1000,
    },
    sortOrder: 1,
  },
  {
    code: 'PRO',
    name: 'Pro',
    description: 'For small teams and agencies.',
    features: {
      crm: {
        contacts: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: {
        rest: true,
        webhooks: true,
        mcp: false,
      },
      ai: {
        agents: false,
      },
      automation: {
        workflows: false,
      },
      reporting: {
        advanced: true,
      },
    },
    limits: {
      workspaces: 3,
      membersPerWorkspace: 5,
      contactsPerWorkspace: 5000,
      companiesPerWorkspace: 2000,
      dealsPerWorkspace: 2000,
      pipelinesPerWorkspace: 5,
      apiRequestsPerMonth: 25000,
    },
    sortOrder: 2,
  },
  {
    code: 'BUSINESS',
    name: 'Business',
    description: 'For growing organizations and teams.',
    features: {
      crm: {
        contacts: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: {
        rest: true,
        webhooks: true,
        mcp: true,
      },
      ai: {
        agents: true,
      },
      automation: {
        workflows: true,
      },
      reporting: {
        advanced: true,
      },
    },
    limits: {
      workspaces: 10,
      membersPerWorkspace: 20,
      contactsPerWorkspace: 25000,
      companiesPerWorkspace: 10000,
      dealsPerWorkspace: 10000,
      pipelinesPerWorkspace: 20,
      apiRequestsPerMonth: 100000,
    },
    sortOrder: 3,
  },
];

async function main() {
  for (const plan of subscriptionPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      create: plan,
      update: plan,
    });

    console.log(`Seeded subscription plan: ${plan.code}`);
  }
}

main()
  .catch((error) => {
    console.error('Failed to seed subscription plans:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
