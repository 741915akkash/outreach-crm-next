import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';

import { prisma } from '@server/shared/db/client.js';
import { emailVerification } from './email-verification.js';
import { bootstrapWorkspace } from '@server/modules/workspace/services/bootstrap-workspace.js';
import { sendEmail } from '@server/services/email/send-email.js';

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,

  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,

    // Called when someone attempts signup with an existing email.
    onExistingUserSignUp: async ({ user }) => {
      console.info('[AUTH] Duplicate signup attempt detected.');

      try {
        await sendEmail({
          to: user.email,
          subject: 'Sign-up attempt using your email',
          text: [
            'Hello,',
            '',
            'Someone attempted to create an Outreach CRM account using your email address.',
            '',
            'No changes were made to your existing account.',
            '',
            'If this was you, please sign in to your existing account.',
            'If this was not you, you can safely ignore this email.',
            '',
            'The Outreach CRM team',
          ].join('\n'),
        });

        console.info('[AUTH] Duplicate signup notification sent.');
      } catch (error) {
        console.error('[AUTH] Failed to send duplicate signup notification:', error);
      }
    },

    // Identify the synthetic response as a duplicate.
    // This intentionally exposes account existence to the signup client.
    customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
      ...coreFields,
      ...additionalFields,
      duplicateEmail: true,
      id,
    }),
  },

  emailVerification,

  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await bootstrapWorkspace({
            userId: user.id,
            userName: user.name,
          });
        },
      },
    },
  },
});
