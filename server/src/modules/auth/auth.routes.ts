import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '@server/shared/db/client.js';
import { sendEmail } from '@server/services/email/send-email.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

import {
  acquireDuplicateNotificationLock,
  completeDuplicateNotification,
  enforceEmailCheckRateLimit,
  releaseDuplicateNotificationLock,
} from './auth-email-protection.js';

const router = Router();

const checkEmailSchema = z.object({
  email: z.string().trim().email().max(254),
});

router.post('/check-email', async (req, res, next) => {
  try {
    // Apply the IP limit before validation so invalid requests count too.
    const clientIp = req.ip ?? req.socket.remoteAddress ?? 'unknown';

    await enforceEmailCheckRateLimit(clientIp);

    const parsed = checkEmailSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Please provide a valid email address.', 400);
    }

    const email = parsed.data.email.trim().toLowerCase();

    const existingUser = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: 'insensitive',
        },
      },
      select: {
        email: true,
        name: true,
      },
    });

    if (!existingUser) {
      res.status(200).json({ available: true });
      return;
    }

    const lock = await acquireDuplicateNotificationLock(email);

    if (lock) {
      let emailSent = false;

      try {
        await sendEmail({
          to: existingUser.email,
          subject: 'Sign-up attempt using your email',
          text: [
            `Hello ${existingUser.name},`,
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

        emailSent = true;

        await completeDuplicateNotification(lock);

        console.info('[AUTH] Duplicate signup notification sent.');
      } catch (error) {
        console.error('[AUTH] Failed to send or record duplicate signup notification:', error);

        // If sending failed, release the lock so a later attempt can retry.
        // If recording the cooldown failed after sending, let the short lock
        // expire naturally instead of immediately allowing another email.
        if (!emailSent) {
          try {
            await releaseDuplicateNotificationLock(lock);
          } catch (releaseError) {
            console.error('[AUTH] Failed to release duplicate notification lock:', releaseError);
          }
        }
      }
    }

    // Do not expose whether a notification was sent or suppressed.
    res.status(200).json({ available: false });
  } catch (error) {
    next(error);
  }
});

export default router;
