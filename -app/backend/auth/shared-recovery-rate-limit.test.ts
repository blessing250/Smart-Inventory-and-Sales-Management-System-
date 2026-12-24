import { expect, test, vi } from 'vitest';
import {
  createSharedRecoveryRateLimiter,
  createUpstashCounterStore,
  RecoveryRateLimitUnavailable,
} from './shared-recovery-rate-limit';

function sharedStore(clock: () => number) {
  const values = new Map<string, { count: number; expiresAt: number }>();
  return async (counters: { identifier: string; limit: number; windowMs: number }[]) => counters.map(counter => {
    const current = values.get(counter.identifier);
    if (!current || current.expiresAt <= clock()) {
      const next = { count: 1, expiresAt: clock() + counter.windowMs };
      values.set(counter.identifier, next);
      return { count: next.count, ttlMs: counter.windowMs };
    }
    current.count++;
    return { count: current.count, ttlMs: current.expiresAt - clock() };
  });
}

test('enforces shared IP limits across independent limiter instances under concurrency and expires windows', async () => {
  let now = 1_000;
  const store = sharedStore(() => now);
  const firstInstance = createSharedRecoveryRateLimiter(store, 'a'.repeat(40));
  const secondInstance = createSharedRecoveryRateLimiter(store, 'a'.repeat(40));

  const results = await Promise.all(Array.from({ length: 40 }, (_, index) =>
    (index % 2 ? firstInstance : secondInstance)('verify', '203.0.113.9')));
  expect(results.filter(result => result === 0)).toHaveLength(30);
  expect(results.filter(result => result > 0)).toHaveLength(10);
  expect(await firstInstance('verify', '203.0.113.9')).toBe(60);

  now += 60_000;
  expect(await secondInstance('verify', '203.0.113.9')).toBe(0);
});

test('applies an additional per-email request limit without retaining raw email identifiers', async () => {
  let now = 0;
  const counters: string[] = [];
  const backingStore = sharedStore(() => now);
  const store = async (specs: { identifier: string; limit: number; windowMs: number }[]) => {
    counters.push(...specs.map(spec => spec.identifier));
    return backingStore(specs);
  };
  const limit = createSharedRecoveryRateLimiter(store, 'b'.repeat(40));
  for (let attempt = 0; attempt < 3; attempt++) {
    expect(await limit('request', '203.0.113.8', 'Owner@Example.test')).toBe(0);
  }
  expect(await limit('request', '203.0.113.8', 'owner@example.test')).toBe(3600);
  now += 60 * 60_000;
  expect(await limit('request', '203.0.113.8', 'owner@example.test')).toBe(0);
  expect(new Set(counters)).toHaveLength(2);
  expect(counters.join(' ')).not.toContain('owner@example.test');
});

test('fails closed on shared-store errors and invalid hash configuration', async () => {
  expect(() => createSharedRecoveryRateLimiter(async () => [], 'short')).toThrow();
  const limit = createSharedRecoveryRateLimiter(async () => { throw new Error('private Redis response'); }, 'c'.repeat(40));
  await expect(limit('request', '203.0.113.8', 'owner@example.test')).rejects.toBeInstanceOf(RecoveryRateLimitUnavailable);
});

test('sends counters to Upstash using one atomic EVAL request and parses retry counters', async () => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ result: [11, 45_000, 4, 3_500] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  }));
  const store = createUpstashCounterStore('https://redis.example.test', 'd'.repeat(40), fetchMock);
  const result = await store([
    { identifier: 'request:ip:hash', limit: 10, windowMs: 60_000 },
    { identifier: 'request:email:hash', limit: 3, windowMs: 3_600_000 },
  ]);

  expect(result).toEqual([{ count: 11, ttlMs: 45_000 }, { count: 4, ttlMs: 3_500 }]);
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toBe('https://redis.example.test/');
  expect(init?.headers).toMatchObject({ authorization: `Bearer ${'d'.repeat(40)}` });
  const command = JSON.parse(String(init?.body)) as string[];
  expect(command[0]).toBe('EVAL');
  expect(command[2]).toBe('2');
  expect(command).toContain('bizflow:recovery:request:ip:hash');
  expect(command).toContain('bizflow:recovery:request:email:hash');
});

