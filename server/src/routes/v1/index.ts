import { Router } from 'express';

import workspaceRouter from '@server/modules/workspace/workspace.routes.js';
import invitationRouter from '@server/modules/invitation/invitation.routes.js';
import leadRouter from '@server/modules/lead/lead.routes.js';
import companyRouter from '@server/modules/company/company.routes.js';
import dealRouter from '@server/modules/deal/deal.routes.js';
import taskRouter from '@server/modules/task/task.routes.js';
import pipelineRouter from '@server/modules/pipeline/pipeline.routes.js';
import billingRouter from '@server/modules/billing/billing.routes.js';
import authRouter from '@server/modules/auth/auth.routes.js';
import dashboardRouter from '@server/modules/dashboard/dashboard.routes.js';
import activityRouter from '@server/modules/activity/activity.routes.js';

const router = Router();

router.use('/workspaces', workspaceRouter);
router.use('/invitations', invitationRouter);
router.use('/workspaces/:workspaceId/leads', leadRouter);
router.use('/workspaces/:workspaceId/companies', companyRouter);
router.use('/workspaces/:workspaceId/deals', dealRouter);
router.use('/workspaces/:workspaceId/tasks', taskRouter);
router.use('/workspaces/:workspaceId/pipelines', pipelineRouter);
router.use('/billing', billingRouter);
router.use('/auth', authRouter);
router.use('/workspaces/:workspaceId/dashboard', dashboardRouter);
router.use('/workspaces/:workspaceId/activities', activityRouter);

export default router;
