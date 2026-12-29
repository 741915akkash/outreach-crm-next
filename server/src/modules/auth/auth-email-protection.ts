import { createHash, randomUUID } from 'node:crypto';

import { redisConnection } from '@server/shared/queue/index.js';
import { AppError } from '@server/shared/errors/app-error.js';
import { ERROR_CODES } from '@server/shared/errors/error-codes.js';

const IP_LIMIT = Number(process.env.AUTH_EMAIL_CHECK_IP_LIMIT ?? 20);
const IP_WINDOW_SECONDS = Number(process.env.AUTH_EMAIL_CHECK_WINDOW_SECONDS ?? 900);

const EMAIL_COOLDOWN_SECONDS = Number(process.env.AUTH_DUPLICATE_EMAIL_COOLDOWN_SECONDS ?? 86400);

const NOTIFICATION_LOCK_SECONDS = 60;

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function validatePositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
}

validatePositiveInteger(IP_LIMIT, 'AUTH_EMAIL_CHECK_IP_LIMIT');
validatePositiveInteger(IP_WINDOW_SECONDS, 'AUTH_EMAIL_CHECK_WINDOW_SECONDS');
validatePositiveInteger(EMAIL_COOLDOWN_SECONDS, 'AUTH_DUPLICATE_EMAIL_COOLDOWN_SECONDS');

const incrementRateLimitScript = `
  local count = redis.call('INCR', KEYS[1])

  if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end

  return count
`;

const completeNotificationScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    redis.call('SET', KEYS[1], 'sent', 'EX', ARGV[2])
    return 1
  end

  return 0
`;

const releaseNotificationScript = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end

  return 0
`;

export async function enforceEmailCheckRateLimit(ip: string): Promise<void> {
  const key = `auth:email-check:ip:${hash(ip)}`;

  const count = Number(await redisConnection.eval(incrementRateLimitScript, 1, key, String(IP_WINDOW_SECONDS)));

  if (count > IP_LIMIT) {
    throw new AppError(ERROR_CODES.RATE_LIMITED, 'Too many requests. Please try again later.', 429);
  }
}

export async function acquireDuplicateNotificationLock(email: string): Promise<{ key: string; token: string } | null> {
  const key = `auth:email-check:notification:${hash(email.toLowerCase())}`;
  const token = randomUUID();

  const result = await redisConnection.set(key, token, 'EX', NOTIFICATION_LOCK_SECONDS, 'NX');

  return result === 'OK' ? { key, token } : null;
}

export async function completeDuplicateNotification(lock: { key: string; token: string }): Promise<void> {
  await redisConnection.eval(completeNotificationScript, 1, lock.key, lock.token, String(EMAIL_COOLDOWN_SECONDS));
}

export async function releaseDuplicateNotificationLock(lock: { key: string; token: string }): Promise<void> {
  await redisConnection.eval(releaseNotificationScript, 1, lock.key, lock.token);
}
