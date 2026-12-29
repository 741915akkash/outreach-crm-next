import express from 'express';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  sendEmail: vi.fn(),
  enforceEmailCheckRateLimit: vi.fn(),
  acquireDuplicateNotificationLock: vi.fn(),
  completeDuplicateNotification: vi.fn(),
  releaseDuplicateNotificationLock: vi.fn(),
}));

vi.mock('@server/shared/db/client.js', () => ({
  prisma: {
    user: {
      findFirst: mocks.findFirst,
    },
  },
}));

vi.mock('@server/services/email/send-email.js', () => ({
  sendEmail: mocks.sendEmail,
}));

vi.mock('@server/modules/auth/auth-email-protection.js', () => ({
  enforceEmailCheckRateLimit: mocks.enforceEmailCheckRateLimit,
  acquireDuplicateNotificationLock: mocks.acquireDuplicateNotificationLock,
  completeDuplicateNotification: mocks.completeDuplicateNotification,
  releaseDuplicateNotificationLock: mocks.releaseDuplicateNotificationLock,
}));

import authRouter from '@server/modules/auth/auth.routes.js';
import { errorHandler } from '@server/shared/errors/error-response.js';

describe('POST /auth/check-email', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();

    app.use(express.json());
    app.use('/auth', authRouter);
    app.use(errorHandler);

    server = createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.enforceEmailCheckRateLimit.mockResolvedValue(undefined);
    mocks.findFirst.mockResolvedValue(null);
    mocks.sendEmail.mockResolvedValue(undefined);
    mocks.acquireDuplicateNotificationLock.mockResolvedValue({
      key: 'notification-key',
      token: 'notification-token',
    });
    mocks.completeDuplicateNotification.mockResolvedValue(undefined);
    mocks.releaseDuplicateNotificationLock.mockResolvedValue(undefined);
  });

  async function checkEmail(body: unknown) {
    return fetch(`${baseUrl}/auth/check-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  }

  it('returns available true for a new email', async () => {
    const response = await checkEmail({
      email: 'new@example.com',
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      available: true,
    });

    expect(mocks.findFirst).toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('returns available false and sends a notification for an existing email', async () => {
    mocks.findFirst.mockResolvedValue({
      email: 'existing@example.com',
      name: 'Existing User',
    });

    const response = await checkEmail({
      email: 'existing@example.com',
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      available: false,
    });

    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'existing@example.com',
        subject: 'Sign-up attempt using your email',
      }),
    );

    expect(mocks.completeDuplicateNotification).toHaveBeenCalledWith({
      key: 'notification-key',
      token: 'notification-token',
    });
  });

  it('does not send another notification when the cooldown lock exists', async () => {
    mocks.findFirst.mockResolvedValue({
      email: 'existing@example.com',
      name: 'Existing User',
    });

    mocks.acquireDuplicateNotificationLock.mockResolvedValue(null);

    const response = await checkEmail({
      email: 'existing@example.com',
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      available: false,
    });

    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('releases the notification lock when sending fails', async () => {
    mocks.findFirst.mockResolvedValue({
      email: 'existing@example.com',
      name: 'Existing User',
    });

    mocks.sendEmail.mockRejectedValue(new Error('SMTP unavailable'));

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await checkEmail({
      email: 'existing@example.com',
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      available: false,
    });

    expect(mocks.releaseDuplicateNotificationLock).toHaveBeenCalledWith({
      key: 'notification-key',
      token: 'notification-token',
    });

    expect(mocks.completeDuplicateNotification).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it('returns validation error for an invalid email', async () => {
    const response = await checkEmail({
      email: 'not-an-email',
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
      },
    });

    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('returns rate limited when the IP limit is exceeded', async () => {
    const { AppError } = await import('@server/shared/errors/app-error.js');

    mocks.enforceEmailCheckRateLimit.mockRejectedValue(
      new AppError('RATE_LIMITED', 'Too many requests. Please try again later.', 429),
    );

    const response = await checkEmail({
      email: 'new@example.com',
    });

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      error: {
        code: 'RATE_LIMITED',
      },
    });

    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it('returns an internal error when Redis is unavailable', async () => {
    mocks.enforceEmailCheckRateLimit.mockRejectedValue(new Error('Redis unavailable'));

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await checkEmail({
      email: 'new@example.com',
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: {
        code: 'INTERNAL_ERROR',
      },
    });

    expect(mocks.findFirst).not.toHaveBeenCalled();

    consoleError.mockRestore();
  });
});
