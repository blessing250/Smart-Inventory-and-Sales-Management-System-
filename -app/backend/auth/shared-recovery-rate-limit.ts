import { createHmac } from 'node:crypto';

export type RecoveryAction = 'request' | 'verify' | 'reset';
type Counter = { identifier: string; limit: number; windowMs: number };
type CounterResult = { count: number; ttlMs: number };
export type CounterStore = (counters: Counter[]) => Promise<CounterResult[]>;

const policies: Record<RecoveryAction, { ip: number; windowMs: number; email?: number; emailWindowMs?: number }> = {
  request: { ip: 10, windowMs: 60_000, email: 3, emailWindowMs: 60 * 60_000 },
  verify: { ip: 30, windowMs: 60_000 },
  reset: { ip: 8, windowMs: 60_000 },
};

const script = `
local results = {}
for i = 1, #KEYS do
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then redis.call('PEXPIRE', KEYS[i], ARGV[(i * 2) - 1]) end
  results[(i * 2) - 1] = count
  results[i * 2] = redis.call('PTTL', KEYS[i])
end
return results`;

export class RecoveryRateLimitUnavailable extends Error {
  constructor() {
    super('Recovery protection is temporarily unavailable.');
    this.name = 'RecoveryRateLimitUnavailable';
  }
}

export function createSharedRecoveryRateLimiter(store: CounterStore, hashSecret: string) {
  if (hashSecret.length < 32) throw new Error('A strong recovery rate-limit hash secret is required.');
  const digest = (kind: 'ip' | 'email', value: string) =>
    createHmac('sha256', hashSecret).update(kind).update('\0').update(value).digest('hex');

  return async (action: RecoveryAction, ip: string, email?: string) => {
    const policy = policies[action];
    const counters: Counter[] = [{
      identifier: `${action}:ip:${digest('ip', ip)}`,
      limit: policy.ip,
      windowMs: policy.windowMs,
    }];
    if (action === 'request' && email && policy.email && policy.emailWindowMs) {
      counters.push({
        identifier: `${action}:email:${digest('email', email.trim().toLowerCase())}`,
        limit: policy.email,
        windowMs: policy.emailWindowMs,
      });
    }

    let results: CounterResult[];
    try {
      results = await store(counters);
    } catch {
      throw new RecoveryRateLimitUnavailable();
    }
    if (results.length !== counters.length || results.some(result => !Number.isSafeInteger(result.count) ||
        result.count < 1 || !Number.isFinite(result.ttlMs) || result.ttlMs < 0)) {
      throw new RecoveryRateLimitUnavailable();
    }
    const blocked = results.filter((result, index) => result.count > counters[index].limit);
    return blocked.length ? Math.max(1, Math.ceil(Math.max(...blocked.map(result => result.ttlMs)) / 1000)) : 0;
  };
}

export function createUpstashCounterStore(url: string, token: string, request: typeof fetch = fetch): CounterStore {
  let endpoint: URL;
  try {
    endpoint = new URL(url);
  } catch {
    throw new Error('Invalid shared recovery limiter URL.');
  }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || !token.trim()) {
    throw new Error('Invalid shared recovery limiter configuration.');
  }

  return async counters => {
    if (!counters.length) return [];
    const keys = counters.map(counter => `bizflow:recovery:${counter.identifier}`);
    const args = counters.flatMap(counter => [String(counter.windowMs), String(counter.limit)]);
    const command = ['EVAL', script, String(keys.length), ...keys, ...args];
    const response = await request(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(command),
    });
    if (!response.ok) throw new Error('Shared rate limiter request failed.');
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || !('result' in payload) || !Array.isArray(payload.result)) {
      throw new Error('Invalid shared rate limiter response.');
    }
    const values = payload.result.map(Number);
    if (values.length !== counters.length * 2 || values.some(value => !Number.isSafeInteger(value))) {
      throw new Error('Invalid shared rate limiter counters.');
    }
    return counters.map((_, index) => ({ count: values[index * 2], ttlMs: values[index * 2 + 1] }));
  };
}

export function configuredSharedRecoveryRateLimiter() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || token.length < 32) return undefined;
  return createSharedRecoveryRateLimiter(createUpstashCounterStore(url, token), token);
}
