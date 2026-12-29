import { beforeEach, describe, expect, it, vi } from 'vitest';

const { redisConnection } = vi.hoisted(() => ({
  redisConnection: {
    eval: vi.fn(),
    set: vi.fn(),
  },
}));

vi.mock('@server/shared/queue/index.js', () => ({
  redisConnection,
}));

import {
  acquireDuplicateNotificationLock,
  completeDuplicateNotification,
  enforceEmailCheckRateLimit,
  releaseDuplicateNotificationLock,
} from '@server/modules/auth/auth-email-protection.js';

describe('auth email protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('enforceEmailCheckRateLimit', () => {
    it('increments the IP counter using an anonymized Redis key', async () => {
      redisConnection.eval.mockResolvedValue(1);

      await enforceEmailCheckRateLimit('127.0.0.1');

      expect(redisConnection.eval).toHaveBeenCalledWith(
        expect.any(String),
        1,
        expect.stringMatching(/^auth:email-check:ip:[a-f0-9]{64}$/),
        '900',
      );

      expect(redisConnection.eval.mock.calls[0][2]).not.toContain('127.0.0.1');
    });

    it('allows requests within the configured limit', async () => {
      redisConnection.eval.mockResolvedValue(20);

      await expect(enforceEmailCheckRateLimit('127.0.0.1')).resolves.toBeUndefined();
    });

    it('throws RATE_LIMITED when the IP exceeds the limit', async () => {
      redisConnection.eval.mockResolvedValue(21);

      await expect(enforceEmailCheckRateLimit('127.0.0.1')).rejects.toMatchObject({
        code: 'RATE_LIMITED',
        status: 429,
      });
    });

    it('propagates Redis failures', async () => {
      redisConnection.eval.mockRejectedValue(new Error('Redis unavailable'));

      await expect(enforceEmailCheckRateLimit('127.0.0.1')).rejects.toThrow('Redis unavailable');
    });
  });

  describe('duplicate notification lock', () => {
    it('acquires a lock for an email address', async () => {
      redisConnection.set.mockResolvedValue('OK');

      const lock = await acquireDuplicateNotificationLock('person@example.com');

      expect(lock).not.toBeNull();
      expect(lock?.token).toBeTruthy();

      expect(redisConnection.set).toHaveBeenCalledWith(
        expect.stringMatching(/^auth:email-check:notification:[a-f0-9]{64}$/),
        expect.any(String),
        'EX',
        60,
        'NX',
      );
    });

    it('normalizes email casing when creating the lock key', async () => {
      redisConnection.set.mockResolvedValue('OK');

      await acquireDuplicateNotificationLock('Person@Example.com');

      const firstKey = redisConnection.set.mock.calls[0][0];

      redisConnection.set.mockClear();

      await acquireDuplicateNotificationLock('person@example.com');

      const secondKey = redisConnection.set.mock.calls[0][0];

      expect(firstKey).toBe(secondKey);
    });

    it('returns null when another request already owns the lock', async () => {
      redisConnection.set.mockResolvedValue(null);

      await expect(acquireDuplicateNotificationLock('person@example.com')).resolves.toBeNull();
    });

    it('propagates Redis failures when acquiring a lock', async () => {
      redisConnection.set.mockRejectedValue(new Error('Redis unavailable'));

      await expect(acquireDuplicateNotificationLock('person@example.com')).rejects.toThrow('Redis unavailable');
    });

    it('completes a notification cooldown using the lock token', async () => {
      redisConnection.eval.mockResolvedValue(1);

      const lock = {
        key: 'notification-key',
        token: 'lock-token',
      };

      await completeDuplicateNotification(lock);

      expect(redisConnection.eval).toHaveBeenCalledWith(
        expect.stringContaining("redis.call('SET'"),
        1,
        lock.key,
        lock.token,
        '86400',
      );
    });

    it('releases a notification lock using its token', async () => {
      redisConnection.eval.mockResolvedValue(1);

      const lock = {
        key: 'notification-key',
        token: 'lock-token',
      };

      await releaseDuplicateNotificationLock(lock);

      expect(redisConnection.eval).toHaveBeenCalledWith(
        expect.stringContaining("redis.call('DEL'"),
        1,
        lock.key,
        lock.token,
      );
    });
  });
});
