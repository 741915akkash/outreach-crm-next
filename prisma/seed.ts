import 'dotenv/config';
import { randomUUID } from 'node:crypto';

import { prisma } from '../server/src/shared/db/client.js';

import { createCompany } from '../server/src/modules/company/services/create-company.js';
import { createLead } from '../server/src/modules/lead/services/create-lead.js';
import { createDeal } from '../server/src/modules/deal/services/create-deal.js';
import { createTask } from '../server/src/modules/task/services/create-task.js';
import { createPipeline } from '../server/src/modules/pipeline/services/create-pipeline.js';
import { createPipelineStage } from '../server/src/modules/pipeline/services/create-pipeline-stage.js';

const subscriptionPlans = [
  {
    code: 'FREE',
    name: 'Free',
    description: 'For individuals getting started with CRM.',
    features: {
      crm: {
        leads: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: { rest: true, webhooks: false, mcp: false },
      ai: { agents: false },
      automation: { workflows: false },
      reporting: { advanced: false },
    },
    limits: {
      workspaces: 1,
      membersPerWorkspace: 2,
      leadsPerWorkspace: 500,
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
        leads: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: { rest: true, webhooks: true, mcp: false },
      ai: { agents: false },
      automation: { workflows: false },
      reporting: { advanced: true },
    },
    limits: {
      workspaces: 3,
      membersPerWorkspace: 5,
      leadsPerWorkspace: 5000,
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
        leads: true,
        companies: true,
        deals: true,
        pipelines: true,
        tasks: true,
        activities: true,
        dashboard: true,
      },
      api: { rest: true, webhooks: true, mcp: true },
      ai: { agents: true },
      automation: { workflows: true },
      reporting: { advanced: true },
    },
    limits: {
      workspaces: 10,
      membersPerWorkspace: 20,
      leadsPerWorkspace: 25000,
      companiesPerWorkspace: 10000,
      dealsPerWorkspace: 10000,
      pipelinesPerWorkspace: 20,
      apiRequestsPerMonth: 100000,
    },
    sortOrder: 3,
  },
];

const defaultPipeline = {
  name: 'Sales Pipeline',
  stages: [
    { name: 'New', color: '#64748b' },
    { name: 'Qualified', color: '#3b82f6' },
    { name: 'Proposal', color: '#8b5cf6' },
  ],
};

const demoCompanies = [
  {
    name: 'Acme Technologies',
    website: 'https://example.com',
    industry: 'Software',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    description: 'B2B SaaS company building business productivity tools.',
  },
  {
    name: 'Northstar Digital',
    website: 'https://example.org',
    industry: 'Technology',
    city: 'Gurugram',
    state: 'Haryana',
    country: 'India',
    description: 'Digital transformation and technology consulting.',
  },
  {
    name: 'BrightPath Solutions',
    website: 'https://example.net',
    industry: 'Consulting',
    city: 'Mumbai',
    state: 'Maharashtra',
    country: 'India',
    description: 'Business process and technology consulting firm.',
  },
  {
    name: 'CloudPeak Systems',
    website: 'https://example.edu',
    industry: 'Cloud Computing',
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    description: 'Cloud infrastructure and managed services provider.',
  },
  {
    name: 'Greenfield Ventures',
    website: 'https://example.co',
    industry: 'Financial Services',
    city: 'New Delhi',
    state: 'Delhi',
    country: 'India',
    description: 'Investment and financial advisory company.',
  },
];

const demoLeads = [
  {
    name: 'Aarav Sharma',
    email: 'aarav.sharma@example.com',
    phone: '+919876500001',
    company: 'Acme Technologies',
    stage: 0,
  },
  {
    name: 'Priya Mehta',
    email: 'priya.mehta@example.com',
    phone: '+919876500002',
    company: 'Acme Technologies',
    stage: 1,
  },
  {
    name: 'Rohan Verma',
    email: 'rohan.verma@example.com',
    phone: '+919876500003',
    company: 'Northstar Digital',
    stage: 0,
  },
  {
    name: 'Ananya Gupta',
    email: 'ananya.gupta@example.com',
    phone: '+919876500004',
    company: 'Northstar Digital',
    stage: 2,
  },
  {
    name: 'Kabir Malhotra',
    email: 'kabir.m@example.com',
    phone: '+919876500005',
    company: 'BrightPath Solutions',
    stage: 1,
  },
  {
    name: 'Isha Kapoor',
    email: 'isha.kapoor@example.com',
    phone: '+919876500006',
    company: 'BrightPath Solutions',
    stage: 0,
  },
  { name: 'Dev Patel', email: 'dev.patel@example.com', phone: '+919876500007', company: 'CloudPeak Systems', stage: 2 },
  {
    name: 'Meera Nair',
    email: 'meera.nair@example.com',
    phone: '+919876500008',
    company: 'CloudPeak Systems',
    stage: 1,
  },
  {
    name: 'Arjun Reddy',
    email: 'arjun.reddy@example.com',
    phone: '+919876500009',
    company: 'Greenfield Ventures',
    stage: 0,
  },
  {
    name: 'Sara Khan',
    email: 'sara.khan@example.com',
    phone: '+919876500010',
    company: 'Greenfield Ventures',
    stage: 2,
  },
];

const demoDeals = [
  {
    name: 'Acme CRM Implementation',
    company: 'Acme Technologies',
    lead: 'aarav.sharma@example.com',
    value: '85000',
    stage: 1,
  },
  {
    name: 'Northstar Enterprise Contract',
    company: 'Northstar Digital',
    lead: 'rohan.verma@example.com',
    value: '250000',
    stage: 2,
  },
  {
    name: 'BrightPath Consulting Retainer',
    company: 'BrightPath Solutions',
    lead: 'kabir.m@example.com',
    value: '120000',
    stage: 0,
  },
  {
    name: 'CloudPeak Migration Project',
    company: 'CloudPeak Systems',
    lead: 'dev.patel@example.com',
    value: '180000',
    stage: 1,
  },
  {
    name: 'Greenfield Platform Subscription',
    company: 'Greenfield Ventures',
    lead: 'arjun.reddy@example.com',
    value: '95000',
    stage: 0,
  },
  {
    name: 'Acme Annual Support Renewal',
    company: 'Acme Technologies',
    lead: 'priya.mehta@example.com',
    value: '45000',
    stage: 2,
  },
];

const demoTasks = [
  {
    title: 'Prepare Acme product demonstration',
    lead: 'aarav.sharma@example.com',
    deal: 'Acme CRM Implementation',
    priority: 'P1' as const,
    days: -2,
  },
  {
    title: 'Follow up with Northstar decision maker',
    lead: 'rohan.verma@example.com',
    deal: 'Northstar Enterprise Contract',
    priority: 'P1' as const,
    days: 1,
  },
  {
    title: 'Send BrightPath proposal',
    lead: 'kabir.m@example.com',
    deal: 'BrightPath Consulting Retainer',
    priority: 'P2' as const,
    days: 2,
  },
  {
    title: 'Review cloud migration requirements',
    lead: 'dev.patel@example.com',
    deal: 'CloudPeak Migration Project',
    priority: 'P2' as const,
    days: 4,
  },
  {
    title: 'Schedule Greenfield discovery call',
    lead: 'arjun.reddy@example.com',
    deal: 'Greenfield Platform Subscription',
    priority: 'P3' as const,
    days: 5,
  },
  {
    title: 'Share updated pricing with Acme',
    lead: 'priya.mehta@example.com',
    deal: 'Acme Annual Support Renewal',
    priority: 'P2' as const,
    days: -1,
  },
  {
    title: 'Contact Northstar about proposal feedback',
    lead: 'ananya.gupta@example.com',
    deal: 'Northstar Enterprise Contract',
    priority: 'P3' as const,
    days: 7,
  },
  {
    title: 'Prepare BrightPath project outline',
    lead: 'isha.kapoor@example.com',
    deal: 'BrightPath Consulting Retainer',
    priority: 'P2' as const,
    days: 3,
  },
];

async function seedSubscriptionPlans() {
  for (const plan of subscriptionPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      create: plan,
      update: plan,
    });

    console.log(`Seeded subscription plan: ${plan.code}`);
  }
}

async function seedCrmData() {
  const requestedWorkspaceId = process.env.WORKSPACE_ID;

  const workspaces = await prisma.workspace.findMany({
    ...(requestedWorkspaceId ? { where: { id: requestedWorkspaceId } } : {}),
    take: 2,
    select: { id: true },
  });

  if (workspaces.length === 0) {
    throw new Error('No matching workspace found. Check WORKSPACE_ID.');
  }

  if (!requestedWorkspaceId && workspaces.length > 1) {
    throw new Error('Multiple workspaces found. Set WORKSPACE_ID before seeding.');
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaces[0].id },
    select: {
      id: true,
      organizationId: true,
      memberships: {
        where: { role: 'OWNER' },
        take: 1,
        select: { userId: true, role: true },
      },
      pipelines: {
        orderBy: { createdAt: 'asc' },
        take: 1,
        select: { id: true, name: true },
      },
      sources: {
        orderBy: { id: 'asc' },
        take: 1,
        select: { id: true },
      },
    },
  });

  if (!workspace) throw new Error('Workspace not found.');

  const owner = workspace.memberships[0];
  if (!owner) throw new Error('Workspace has no OWNER membership.');

  const context = {
    actor: { type: 'USER' as const, id: owner.userId },
    requestId: `seed-${randomUUID()}`,
    workspace: {
      workspaceId: workspace.id,
      organizationId: workspace.organizationId,
      role: owner.role,
    },
  };

  // Create a pipeline if the workspace does not have one.
  let pipelineId = workspace.pipelines[0]?.id;

  if (!pipelineId) {
    const createdPipeline = await createPipeline(context, defaultPipeline);
    pipelineId = createdPipeline.id;
    console.log(`Created pipeline: ${createdPipeline.name}`);
  }

  // Load stages for the selected pipeline.
  let stages = await prisma.pipelineStage.findMany({
    where: {
      pipelineId,
      pipeline: {
        workspaceId: workspace.id,
      },
    },
    orderBy: { position: 'asc' },
    select: { id: true, name: true },
  });

  // Add default stages if an existing pipeline has none.
  if (stages.length === 0) {
    for (const stage of defaultPipeline.stages) {
      await createPipelineStage(context, pipelineId, stage);
    }

    stages = await prisma.pipelineStage.findMany({
      where: {
        pipelineId,
        pipeline: {
          workspaceId: workspace.id,
        },
      },
      orderBy: { position: 'asc' },
      select: { id: true, name: true },
    });

    console.log(`Created ${stages.length} stages.`);
  }

  if (stages.length === 0) {
    throw new Error('Unable to create or find pipeline stages.');
  }

  const stageAt = (index: number) => stages[Math.min(index, stages.length - 1)].id;

  const companyIds = new Map<string, number>();
  const leadIds = new Map<string, number>();
  const dealIds = new Map<string, number>();

  const counts = {
    companies: 0,
    leads: 0,
    deals: 0,
    tasks: 0,
  };

  console.log(`\nSeeding CRM workspace: ${workspace.id}`);

  // Companies
  for (const data of demoCompanies) {
    const existing = await prisma.company.findUnique({
      where: {
        workspaceId_name: {
          workspaceId: workspace.id,
          name: data.name,
        },
      },
      select: { id: true },
    });

    const company = existing ?? (await createCompany(context, data));
    companyIds.set(data.name, company.id);

    if (!existing) counts.companies++;
  }

  // Leads
  for (const data of demoLeads) {
    const existing = await prisma.lead.findUnique({
      where: {
        workspaceId_email: {
          workspaceId: workspace.id,
          email: data.email,
        },
      },
      select: { id: true },
    });

    const lead =
      existing ??
      (await createLead(context, {
        name: data.name,
        email: data.email,
        phone: data.phone,
        companyId: companyIds.get(data.company),
        pipelineId,
        stageId: stageAt(data.stage),
        sourceId: workspace.sources[0]?.id,
      }));

    leadIds.set(data.email, lead.id);

    if (!existing) counts.leads++;
  }

  // Deals
  for (const data of demoDeals) {
    const existing = await prisma.deal.findFirst({
      where: {
        workspaceId: workspace.id,
        name: data.name,
      },
      select: { id: true },
    });

    if (existing) {
      dealIds.set(data.name, existing.id);
      continue;
    }

    const leadId = leadIds.get(data.lead);
    const companyId = companyIds.get(data.company);

    if (!leadId || !companyId) {
      throw new Error(`Missing relationship for deal: ${data.name}`);
    }

    const deal = await createDeal(context, {
      name: data.name,
      companyId,
      pipelineId,
      stageId: stageAt(data.stage),
      value: data.value,
      currency: 'INR',
      description: `Demo opportunity for ${data.company}.`,
      leadIds: [leadId],
      primaryLeadIds: [leadId],
    });

    dealIds.set(data.name, deal.id);
    counts.deals++;
  }

  // Tasks
  for (const data of demoTasks) {
    const existing = await prisma.task.findFirst({
      where: {
        workspaceId: workspace.id,
        title: data.title,
      },
      select: { id: true },
    });

    if (existing) continue;

    const leadId = leadIds.get(data.lead);
    const dealId = dealIds.get(data.deal);

    if (!leadId || !dealId) {
      throw new Error(`Missing relationship for task: ${data.title}`);
    }

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + data.days);

    await createTask(context, {
      title: data.title,
      description: `Follow-up task for ${data.deal}.`,
      priority: data.priority,
      dueDate: dueDate.toISOString(),
      assignedToId: owner.userId,
      leadId,
      dealId,
      visibility: 'EVERYONE',
    });

    counts.tasks++;
  }

  console.log('\nCRM seed results:');
  console.table(counts);
  console.log('Existing matching records were skipped.');
  console.log('Creation events were written through application services.');
}

async function main() {
  await seedSubscriptionPlans();
  await seedCrmData();
}

main()
  .catch((error) => {
    console.error('Failed to seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
