import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createPlaybackToken } from '../src/media/playback-token.js';
import { handleHlsRequest, type EdgeCache, type HlsGatewayEnvironment, type WorkerServiceBinding } from '../../media-worker/src/index.js';
import { InvocationMeter } from '../../media-worker/src/usage-meter.js';

const secret = 'unit-test-media-playback-secret-32-bytes-minimum';

class MemoryCache implements EdgeCache {
  readonly values = new Map<string, Response>();

  async match(request: Request): Promise<Response | undefined> {
    return this.values.get(request.url)?.clone();
  }

  async put(request: Request, response: Response): Promise<void> {
    this.values.set(request.url, response.clone());
  }
}

class FakeMeter implements WorkerServiceBinding {
  count = 0;
  limit = 1000;
  period = 'test-period-2026-12';
  baseline = 0;
  unavailable = false;

  async fetch(): Promise<Response> {
    this.count += 1;
    if (this.unavailable) return Response.json({ error: 'offline' }, { status: 503 });
    const stopAt = Math.ceil(this.limit * 0.6);
    return Response.json({
      allowed: this.count < stopAt,
      warning: this.count >= Math.ceil(this.limit * 0.5),
      count: this.count,
      limit: this.limit,
      period: this.period,
      baseline: this.baseline,
    });
  }
}

function createEnvironment(options: { origin?: (request: Request) => Promise<Response>; limit?: number } = {}) {
  const meter = new FakeMeter();
  if (options.limit !== undefined) meter.limit = options.limit;
  const cache = new MemoryCache();
  const originCalls: Request[] = [];
  const origin: WorkerServiceBinding = {
    async fetch(request: Request) {
      originCalls.push(request);
      if (options.origin) return options.origin(request);
      return new Response('#EXTM3U\n#EXTINF:2,\nsegment-0001.m4s\n', {
        status: 200,
        headers: { 'Content-Type': 'application/vnd.apple.mpegurl' },
      });
    },
  };
  const meterNamespace = {
    idFromName: (name: string) => name,
    get: (id: unknown) => {
      assert.equal(id, 'vertexlearnai-worker-invocations-v1');
      return meter;
    },
  };
  const env: HlsGatewayEnvironment = {
    MEDIA_TOKEN_SECRET: secret,
    VERIFIED_INVOCATION_LIMIT: String(meter.limit),
    VERIFIED_USAGE_PERIOD_ID: meter.period,
    VERIFIED_INVOCATION_BASELINE: String(meter.baseline),
    PLAYER_ALLOWED_ORIGINS: 'https://app.example.test',
    USAGE_METER: meterNamespace,
    PRIVATE_MEDIA_ORIGIN: origin,
    MEDIA_CACHE: cache,
  };
  return { env, meter, cache, originCalls };
}

function createToken(scope = { tenant_id: randomUUID(), course_id: randomUUID(), lecture_id: randomUUID() }, now = Date.now()) {
  const userId = randomUUID();
  return {
    ...scope,
    userId,
    token: createPlaybackToken({ sub: userId, ...scope }, secret, now).token,
  };
}

function mediaRequest(scope: { tenant_id: string; course_id: string; lecture_id: string }, token: string, asset = 'master.m3u8', headers?: HeadersInit) {
  return new Request(`https://media.example.test/hls/${scope.tenant_id}/${scope.course_id}/${scope.lecture_id}/${asset}`, {
    headers: { Authorization: `Bearer ${token}`, ...Object.fromEntries(new Headers(headers).entries()) },
  });
}

const context = { waitUntil: (promise: Promise<unknown>) => { void promise; } };

test('HLS gateway validates token before cache/origin and caches only scoped assets', async () => {
  const { env, meter, cache, originCalls } = createEnvironment();
  const identity = createToken();
  const request = mediaRequest(identity, identity.token);

  const first = await handleHlsRequest(request, env, context);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('X-Media-Cache'), 'MISS');
  assert.equal(first.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(await first.text(), '#EXTM3U\n#EXTINF:2,\nsegment-0001.m4s\n');
  assert.equal(originCalls.length, 1);
  assert.equal(originCalls[0]?.url, `https://private-media-origin.internal/private/${identity.tenant_id}/courses/${identity.course_id}/lectures/${identity.lecture_id}/master.m3u8`);
  assert.equal(originCalls[0]?.headers.has('authorization'), false);
  assert.equal(cache.values.size, 1);

  const second = await handleHlsRequest(request, env, context);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('X-Media-Cache'), 'HIT');
  assert.equal(originCalls.length, 1);
  assert.equal(meter.count, 2, 'cache hits still consume and record Worker invocations');
});

test('HLS cache keys isolate tenant, course and lecture assets', async () => {
  const { env, cache, originCalls } = createEnvironment();
  const first = createToken();
  const second = createToken();

  const firstResponse = await handleHlsRequest(mediaRequest(first, first.token), env, context);
  const secondResponse = await handleHlsRequest(mediaRequest(second, second.token), env, context);
  assert.equal(firstResponse.status, 200);
  assert.equal(secondResponse.status, 200);
  assert.equal(cache.values.size, 2);
  assert.equal(originCalls.length, 2);
  assert.notEqual(originCalls[0]?.url, originCalls[1]?.url);

  const secondHit = await handleHlsRequest(mediaRequest(second, second.token), env, context);
  assert.equal(secondHit.headers.get('X-Media-Cache'), 'HIT');
  assert.equal(originCalls.length, 2);
});

test('HLS gateway rejects missing, expired and cross-resource tokens before cache/origin', async () => {
  const { env, originCalls, meter, cache } = createEnvironment();
  const identity = createToken();
  const missing = await handleHlsRequest(new Request(`https://media.example.test/hls/${identity.tenant_id}/${identity.course_id}/${identity.lecture_id}/master.m3u8`), env, context);
  assert.equal(missing.status, 401);

  const expired = createToken(undefined, Date.now() - 10 * 60 * 1000);
  const expiredResponse = await handleHlsRequest(mediaRequest(expired, expired.token), env, context);
  assert.equal(expiredResponse.status, 401);

  const otherScope = { ...identity, lecture_id: randomUUID() };
  const mismatch = await handleHlsRequest(mediaRequest(otherScope, identity.token), env, context);
  assert.equal(mismatch.status, 403);
  assert.equal(originCalls.length, 0);
  assert.equal(cache.values.size, 0);
  assert.equal(meter.count, 3);
});

test('HLS gateway meters invalid paths and denies origin access at the 60 percent hard stop', async () => {
  const { env, meter, originCalls } = createEnvironment({ limit: 10 });
  const identity = createToken();

  for (let index = 0; index < 5; index += 1) {
    const response = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
    assert.equal(response.status, 200);
  }
  const sixth = await handleHlsRequest(mediaRequest(identity, identity.token, 'segments/0001.m4s'), env, context);
  assert.equal(sixth.status, 503);
  assert.equal((await sixth.json() as { error: string }).error, 'WORKER_QUOTA_HARD_STOP');
  assert.equal(sixth.headers.get('X-Worker-Usage-Warning'), '50-percent');
  assert.equal(originCalls.length, 1, 'the 60 percent request is blocked before a new origin fetch');
  assert.equal(meter.count, 6);
});

test('HLS gateway exposes the 50 percent warning and fails closed when the meter is unavailable', async () => {
  const { env, meter, originCalls } = createEnvironment({ limit: 10 });
  const identity = createToken();
  for (let index = 0; index < 4; index += 1) await handleHlsRequest(mediaRequest(identity, identity.token), env, context);

  const warning = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
  assert.equal(warning.headers.get('X-Worker-Usage-Warning'), '50-percent');

  meter.unavailable = true;
  const unavailable = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json() as { error: string }).error, 'WORKER_QUOTA_UNAVAILABLE');
  assert.equal(originCalls.length, 1, 'the repeated authorized requests are served from the scoped cache');
});

test('HLS gateway fails closed when the verified usage baseline is explicitly blank', async () => {
  const { env, originCalls } = createEnvironment();
  env.VERIFIED_INVOCATION_BASELINE = '';
  const identity = createToken();
  const response = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
  assert.equal(response.status, 503);
  assert.equal((await response.json() as { error: string }).error, 'WORKER_QUOTA_UNAVAILABLE');
  assert.equal(originCalls.length, 0);
});

test('HLS gateway fails closed when its verified usage baseline differs from the meter', async () => {
  const { env, meter, originCalls } = createEnvironment();
  meter.baseline = 1;
  const identity = createToken();
  const response = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
  assert.equal(response.status, 503);
  assert.equal((await response.json() as { error: string }).error, 'WORKER_QUOTA_UNAVAILABLE');
  assert.equal(originCalls.length, 0);
});

test('HLS gateway forwards byte ranges to the private origin and bypasses cache', async () => {
  let seenRange: string | null = null;
  const { env, cache, originCalls } = createEnvironment({
    origin: async (request) => {
      seenRange = request.headers.get('range');
      return new Response('0123', {
        status: 206,
        headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-3/20', 'Accept-Ranges': 'bytes' },
      });
    },
  });
  const identity = createToken();
  const response = await handleHlsRequest(mediaRequest(identity, identity.token, 'segments/part-0001.m4s', { Range: 'bytes=0-3' }), env, context);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 0-3/20');
  assert.equal(response.headers.get('X-Media-Cache'), 'BYPASS');
  assert.equal(seenRange, 'bytes=0-3');
  assert.equal(originCalls.length, 1);
  assert.equal(cache.values.size, 0);
});

test('HLS gateway forwards valid unsatisfiable ranges and rejects malformed ranges before origin', async () => {
  const { env, originCalls } = createEnvironment({
    origin: async () => new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */20', 'Accept-Ranges': 'bytes' },
    }),
  });
  const identity = createToken();
  const validUnsatisfiable = await handleHlsRequest(
    mediaRequest(identity, identity.token, 'segments/part-0001.m4s', { Range: 'bytes=99-100' }), env, context,
  );
  assert.equal(validUnsatisfiable.status, 416);
  assert.equal(validUnsatisfiable.headers.get('content-range'), 'bytes */20');
  assert.equal(originCalls.length, 1);

  const malformed = await handleHlsRequest(
    mediaRequest(identity, identity.token, 'segments/part-0001.m4s', { Range: 'bytes=-' }), env, context,
  );
  assert.equal(malformed.status, 416);
  assert.equal((await malformed.json() as { error: string }).error, 'INVALID_RANGE');
  assert.equal(originCalls.length, 1, 'malformed ranges never reach the private origin');
});

test('HLS gateway fails closed when invocation quota configuration or private origin is missing', async () => {
  const identity = createToken();
  const missingMeter = await handleHlsRequest(mediaRequest(identity, identity.token), { MEDIA_TOKEN_SECRET: secret }, context);
  assert.equal(missingMeter.status, 503);

  const { env } = createEnvironment();
  delete env.PRIVATE_MEDIA_ORIGIN;
  const missingOrigin = await handleHlsRequest(mediaRequest(identity, identity.token), env, context);
  assert.equal(missingOrigin.status, 503);
});


class MemoryMeterStorage {
  private readonly values = new Map<string, unknown>();

  async transaction<T>(operation: (transaction: { get<U>(key: string): Promise<U | undefined>; put(key: string, value: unknown): Promise<void> }) => Promise<T>): Promise<T> {
    return operation({
      get: async <U>(key: string) => this.values.get(key) as U | undefined,
      put: async (key: string, value: unknown) => { this.values.set(key, value); },
    });
  }
}

test('Durable Object invocation meter warns at 50 percent and blocks at 60 percent', async () => {
  const meter = new InvocationMeter({ storage: new MemoryMeterStorage() }, { VERIFIED_INVOCATION_LIMIT: '10', VERIFIED_USAGE_PERIOD_ID: 'test-period-2026-12', VERIFIED_INVOCATION_BASELINE: '0' });
  const decisions: Array<{ allowed: boolean; warning: boolean; count: number }> = [];
  for (let index = 0; index < 6; index += 1) {
    const response = await meter.fetch(new Request('https://meter.internal/reserve', { method: 'POST' }));
    assert.equal(response.status, 200);
    decisions.push(await response.json() as { allowed: boolean; warning: boolean; count: number });
  }
  assert.equal(decisions[3]?.warning, false);
  assert.equal(decisions[4]?.warning, true);
  assert.equal(decisions[4]?.allowed, true);
  assert.equal(decisions[5]?.allowed, false);
});

test('Durable Object invocation meter fails closed when the free allowance is unknown', async () => {
  const meter = new InvocationMeter({ storage: new MemoryMeterStorage() }, { VERIFIED_INVOCATION_LIMIT: '10', VERIFIED_USAGE_PERIOD_ID: 'test-period-2026-12', VERIFIED_INVOCATION_BASELINE: '' });
  const response = await meter.fetch(new Request('https://meter.internal/reserve', { method: 'POST' }));
  assert.equal(response.status, 503);
});


test('Durable Object meter carries verified account usage into a new provider period', async () => {
  const storage = new MemoryMeterStorage();
  const priorPeriod = new InvocationMeter({ storage }, {
    VERIFIED_INVOCATION_LIMIT: '10',
    VERIFIED_USAGE_PERIOD_ID: 'period-a',
    VERIFIED_INVOCATION_BASELINE: '0',
  });
  for (let index = 0; index < 8; index += 1) {
    await priorPeriod.fetch(new Request('https://meter.internal/reserve', { method: 'POST' }));
  }

  const nextPeriod = new InvocationMeter({ storage }, {
    VERIFIED_INVOCATION_LIMIT: '10',
    VERIFIED_USAGE_PERIOD_ID: 'period-b',
    VERIFIED_INVOCATION_BASELINE: '5',
  });
  const response = await nextPeriod.fetch(new Request('https://meter.internal/reserve', { method: 'POST' }));
  assert.equal(response.status, 200);
  const result = await response.json() as { count: number; baseline: number; allowed: boolean };
  assert.equal(result.baseline, 5);
  assert.equal(result.count, 6);
  assert.equal(result.allowed, false, 'verified pre-existing account usage consumes the same 60 percent hard stop');
});

test('HLS gateway enforces exact player CORS origin and counts preflight invocations', async () => {
  const { env, meter, originCalls } = createEnvironment();
  const identity = createToken();
  const url = `https://media.example.test/hls/${identity.tenant_id}/${identity.course_id}/${identity.lecture_id}/master.m3u8`;
  const denied = await handleHlsRequest(new Request(url, {
    headers: { Origin: 'https://untrusted.example.test', Authorization: `Bearer ${identity.token}` },
  }), env, context);
  assert.equal(denied.status, 403);
  assert.equal(originCalls.length, 0);

  const preflight = await handleHlsRequest(new Request(url, {
    method: 'OPTIONS',
    headers: { Origin: 'https://app.example.test', 'Access-Control-Request-Method': 'GET' },
  }), env, context);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://app.example.test');
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Authorization, Range, If-Range');
  assert.equal(meter.count, 2);
  assert.equal(originCalls.length, 0);
});
