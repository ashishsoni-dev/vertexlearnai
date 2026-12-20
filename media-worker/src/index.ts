import type { PlaybackTokenClaims } from '../../backend/src/media/playback-token.js';

export { InvocationMeter } from './usage-meter.js';

const PLAYBACK_TOKEN_AUDIENCE = 'vertexlearn-hls';

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface WorkerServiceBinding {
  fetch(request: Request): Promise<Response>;
}

export interface DurableObjectNamespaceBinding {
  idFromName(name: string): unknown;
  get(id: unknown): WorkerServiceBinding;
}

export interface HlsGatewayEnvironment {
  MEDIA_TOKEN_SECRET?: string;
  VERIFIED_INVOCATION_LIMIT?: string;
  VERIFIED_USAGE_PERIOD_ID?: string;
  VERIFIED_INVOCATION_BASELINE?: string;
  PLAYER_ALLOWED_ORIGINS?: string;
  USAGE_METER?: DurableObjectNamespaceBinding;
  PRIVATE_MEDIA_ORIGIN?: WorkerServiceBinding;
  MEDIA_CACHE?: EdgeCache;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface MeterResult {
  allowed: boolean;
  warning: boolean;
  count: number;
  limit: number;
  period: string;
  baseline: number;
}

interface ParsedPath {
  tenantId: string;
  courseId: string;
  lectureId: string;
  assetPath: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedExtensions = new Set(['m3u8', 'ts', 'm4s', 'mp4', 'vtt']);
const copiedOriginHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];

function jsonResponse(status: number, code: string, meter?: MeterResult, cacheStatus?: string): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (meter) {
    headers.set('X-Worker-Usage-Count', String(meter.count));
    headers.set('X-Worker-Usage-Limit', String(meter.limit));
    headers.set('X-Worker-Usage-Period', meter.period);
    if (meter.warning) headers.set('X-Worker-Usage-Warning', '50-percent');
  }
  if (cacheStatus) headers.set('X-Media-Cache', cacheStatus);
  return Response.json({ error: code }, { status, headers });
}

async function reserveInvocation(env: HlsGatewayEnvironment): Promise<MeterResult | null> {
  const limitText = env.VERIFIED_INVOCATION_LIMIT?.trim() ?? '';
  const configuredPeriod = env.VERIFIED_USAGE_PERIOD_ID?.trim() ?? '';
  const baselineText = env.VERIFIED_INVOCATION_BASELINE?.trim() ?? '';
  const configuredLimit = Number(limitText);
  const configuredBaseline = Number(baselineText);
  const meterNamespace = env.USAGE_METER;
  if (!/^[1-9]\d*$/.test(limitText) || !Number.isSafeInteger(configuredLimit) || !configuredPeriod || configuredPeriod.length > 128
    || !/^\d+$/.test(baselineText) || !Number.isSafeInteger(configuredBaseline) || configuredBaseline < 0 || configuredBaseline > configuredLimit
    || !meterNamespace) return null;

  try {
    const meterId = meterNamespace.idFromName('vertexlearnai-worker-invocations-v1');
    const meterStub = meterNamespace.get(meterId);
    const response = await meterStub.fetch(new Request('https://usage-meter.internal/reserve', { method: 'POST' }));
    if (!response.ok) return null;
    const result = await response.json() as Partial<MeterResult>;
    if (
      typeof result.allowed !== 'boolean'
      || typeof result.warning !== 'boolean'
      || typeof result.count !== 'number'
      || !Number.isSafeInteger(result.count)
      || typeof result.limit !== 'number'
      || !Number.isSafeInteger(result.limit)
      || result.count < 1
      || result.limit !== configuredLimit
      || typeof result.period !== 'string'
      || result.period !== configuredPeriod
      || result.baseline !== configuredBaseline
    ) return null;
    return result as MeterResult;
  } catch {
    return null;
  }
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

function parseAssetPath(pathSegments: string[]): string | null {
  if (pathSegments.length === 0 || pathSegments.length > 8) return null;
  const decoded: string[] = [];
  for (const segment of pathSegments) {
    let value: string;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      value.length === 0
      || value === '.'
      || value === '..'
      || value.includes('/')
      || value.includes('\\')
      || value.includes('\0')
      || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)
    ) return null;
    decoded.push(value);
  }
  const fileName = decoded.at(-1) ?? '';
  const extension = fileName.split('.').at(-1)?.toLowerCase();
  return extension && allowedExtensions.has(extension) ? decoded.join('/') : null;
}

function parsePath(pathname: string): ParsedPath | null {
  const rawSegments = pathname.split('/').filter(Boolean);
  if (rawSegments.length < 5 || rawSegments[0] !== 'hls') return null;
  const [tenantId, courseId, lectureId] = rawSegments.slice(1, 4);
  if (!tenantId || !courseId || !lectureId || !uuidPattern.test(tenantId) || !uuidPattern.test(courseId) || !uuidPattern.test(lectureId)) {
    return null;
  }
  const assetPath = parseAssetPath(rawSegments.slice(4));
  return assetPath ? { tenantId, courseId, lectureId, assetPath } : null;
}

function getAllowedPlayerOrigins(env: HlsGatewayEnvironment): Set<string> {
  const values = (env.PLAYER_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  const safe = values.filter((value) => {
    try {
      const parsed = new URL(value);
      const isLocalHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
      return parsed.origin === value && (parsed.protocol === 'https:' || isLocalHttp)
        && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
    } catch {
      return false;
    }
  });
  return new Set(safe);
}

async function verifyToken(token: string, secret: string): Promise<PlaybackTokenClaims | null> {
  if (secret.trim() !== secret || new TextEncoder().encode(secret).length < 32 || /replace|change-me|placeholder/i.test(secret)) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const payloadBytes = decodeBase64Url(parts[0]);
  const suppliedSignature = decodeBase64Url(parts[1]);
  if (!payloadBytes || !suppliedSignature) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    // Web Crypto's BufferSource typing requires an ArrayBuffer-backed value.
    // Copy the decoded signature into a fresh ArrayBuffer rather than passing
    // Uint8Array<ArrayBufferLike>, which may also reference SharedArrayBuffer.
    const signatureBuffer = new ArrayBuffer(suppliedSignature.byteLength);
    new Uint8Array(signatureBuffer).set(suppliedSignature);
    const valid = await crypto.subtle.verify('HMAC', key, signatureBuffer, new TextEncoder().encode(parts[0]));
    if (!valid) return null;
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    if (
      parsed.aud !== PLAYBACK_TOKEN_AUDIENCE
      || parsed.scope !== 'media:read'
      || typeof parsed.sub !== 'string' || !uuidPattern.test(parsed.sub)
      || typeof parsed.tenant_id !== 'string' || !uuidPattern.test(parsed.tenant_id)
      || typeof parsed.course_id !== 'string' || !uuidPattern.test(parsed.course_id)
      || typeof parsed.lecture_id !== 'string' || !uuidPattern.test(parsed.lecture_id)
      || typeof parsed.jti !== 'string' || !uuidPattern.test(parsed.jti)
      || typeof parsed.iat !== 'number' || !Number.isSafeInteger(parsed.iat)
      || typeof parsed.exp !== 'number' || !Number.isSafeInteger(parsed.exp)
      || parsed.iat > now + 30
      || parsed.exp <= now
      || parsed.exp <= parsed.iat
      || parsed.exp - parsed.iat > 180
    ) return null;
    return parsed as unknown as PlaybackTokenClaims;
  } catch {
    return null;
  }
}

function applyCors(response: Response, request: Request, env: HlsGatewayEnvironment): Response {
  const origin = request.headers.get('origin');
  if (!origin) return response;
  const allowed = getAllowedPlayerOrigins(env);
  if (!allowed.has(origin)) return jsonResponse(403, 'PLAYER_ORIGIN_NOT_ALLOWED');
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Range, If-Range');
  headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, X-Media-Cache, X-Worker-Usage-Count, X-Worker-Usage-Limit, X-Worker-Usage-Period, X-Worker-Usage-Warning');
  headers.set('Vary', 'Origin, Authorization');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function scopedCacheRequest(request: Request, path: ParsedPath): Request {
  const url = new URL(request.url);
  const keyPath = `/__hls_cache/${path.tenantId}/${path.courseId}/${path.lectureId}/${path.assetPath}`;
  // The access token is deliberately omitted from the cache key. Every hit is
  // still metered and authorized before cache lookup; the resource scope is not.
  return new Request(`${url.origin}${keyPath}`, { method: 'GET' });
}

function responseFromOrigin(
  origin: Response,
  meter: MeterResult,
  cacheStatus: string,
  includeBody = true,
): Response {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Authorization',
    'X-Media-Cache': cacheStatus,
    'X-Worker-Usage-Count': String(meter.count),
    'X-Worker-Usage-Limit': String(meter.limit),
    'X-Worker-Usage-Period': meter.period,
  });
  if (meter.warning) headers.set('X-Worker-Usage-Warning', '50-percent');
  for (const header of copiedOriginHeaders) {
    const value = origin.headers.get(header);
    if (value !== null) headers.set(header, value);
  }
  return new Response(includeBody ? origin.body : null, { status: origin.status, headers });
}

export async function handleHlsRequest(
  request: Request,
  env: HlsGatewayEnvironment,
  context: WorkerExecutionContext = { waitUntil: (promise) => { void promise; } },
): Promise<Response> {
  // Reserve before URL, method, auth, cache or origin handling: errors, retries,
  // preflight requests, and cache hits all consume an invocation.
  const meter = await reserveInvocation(env);
  if (!meter) return applyCors(jsonResponse(503, 'WORKER_QUOTA_UNAVAILABLE'), request, env);
  if (!meter.allowed) return applyCors(jsonResponse(503, 'WORKER_QUOTA_HARD_STOP', meter), request, env);

  const url = new URL(request.url);
  const path = parsePath(url.pathname);
  if (!path || url.search) return applyCors(jsonResponse(404, 'MEDIA_RESOURCE_NOT_FOUND', meter), request, env);
  const requestOrigin = request.headers.get('origin');
  const allowedOrigins = getAllowedPlayerOrigins(env);
  if (requestOrigin && !allowedOrigins.has(requestOrigin)) {
    return jsonResponse(403, 'PLAYER_ORIGIN_NOT_ALLOWED', meter);
  }

  if (request.method === 'OPTIONS') {
    const origin = requestOrigin;
    if (!origin) return jsonResponse(403, 'PLAYER_ORIGIN_NOT_ALLOWED', meter);
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Range, If-Range',
      'Access-Control-Max-Age': '300',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, X-Media-Cache, X-Worker-Usage-Count, X-Worker-Usage-Limit, X-Worker-Usage-Period, X-Worker-Usage-Warning',
      'Vary': 'Origin, Authorization',
      'X-Worker-Usage-Count': String(meter.count),
      'X-Worker-Usage-Limit': String(meter.limit),
      'X-Worker-Usage-Period': meter.period,
    });
    if (meter.warning) headers.set('X-Worker-Usage-Warning', '50-percent');
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return applyCors(jsonResponse(405, 'METHOD_NOT_ALLOWED', meter), request, env);
  }

  const authorization = request.headers.get('authorization');
  const match = authorization?.match(/^Bearer\s+([^\s]+)$/i);
  const mediaTokenSecret = env.MEDIA_TOKEN_SECRET;
  if (!match?.[1] || !mediaTokenSecret) return applyCors(jsonResponse(401, 'MEDIA_TOKEN_REQUIRED', meter), request, env);
  const claims = await verifyToken(match[1], mediaTokenSecret);
  if (!claims) return applyCors(jsonResponse(401, 'MEDIA_TOKEN_INVALID_OR_EXPIRED', meter), request, env);
  if (
    claims.tenant_id !== path.tenantId
    || claims.course_id !== path.courseId
    || claims.lecture_id !== path.lectureId
  ) return applyCors(jsonResponse(403, 'MEDIA_TOKEN_SCOPE_MISMATCH', meter), request, env);

  const privateMediaOrigin = env.PRIVATE_MEDIA_ORIGIN;
  if (!privateMediaOrigin) return applyCors(jsonResponse(503, 'PRIVATE_MEDIA_ORIGIN_UNAVAILABLE', meter), request, env);
  const range = request.headers.get('range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return applyCors(jsonResponse(416, 'INVALID_RANGE', meter), request, env);

  const cache = env.MEDIA_CACHE
    ?? (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
  const cacheable = request.method === 'GET' && !range && Boolean(cache);
  const cacheRequest = cacheable ? scopedCacheRequest(request, path) : null;

  if (cache && cacheable && cacheRequest) {
    try {
      const cached = await cache.match(cacheRequest);
      if (cached) return applyCors(responseFromOrigin(cached, meter, 'HIT'), request, env);
    } catch {
      // A cache failure is not a media authorization failure; fall through to
      // the private origin, while keeping the request counted.
    }
  }

  const originPath = `/private/${path.tenantId}/courses/${path.courseId}/lectures/${path.lectureId}/${path.assetPath}`;
  const originHeaders = new Headers();
  if (range) originHeaders.set('Range', range);
  const ifRange = request.headers.get('if-range');
  if (ifRange && range) originHeaders.set('If-Range', ifRange);

  try {
    const originRequest = new Request(`https://private-media-origin.internal${originPath}`, {
      method: request.method,
      headers: originHeaders,
      redirect: 'manual',
    });
    const originResponse = await privateMediaOrigin.fetch(originRequest);
    const contentRange = originResponse.headers.get('content-range') ?? '';
    const validRangeResponse = originResponse.status === 404
      || (originResponse.status === 206 && /^bytes \d+-\d+\/\d+$/.test(contentRange))
      || (originResponse.status === 416 && /^bytes \*\/(?:\d+|\*)$/.test(contentRange));
    if (range && !validRangeResponse) {
      return applyCors(jsonResponse(502, 'PRIVATE_ORIGIN_RANGE_UNSUPPORTED', meter, 'BYPASS'), request, env);
    }
    if (!range && originResponse.status !== 200 && originResponse.status !== 404) {
      return applyCors(jsonResponse(502, 'PRIVATE_MEDIA_ORIGIN_ERROR', meter, 'BYPASS'), request, env);
    }

    if (cache && cacheable && cacheRequest && originResponse.status === 200) {
      const contentType = originResponse.headers.get('content-type')?.toLowerCase() ?? '';
      const setCookie = originResponse.headers.has('set-cookie');
      if (!setCookie && (contentType.includes('mpegurl') || contentType.startsWith('video/') || contentType.startsWith('text/vtt') || contentType.includes('mp2t'))) {
        const cacheHeaders = new Headers(originResponse.headers);
        cacheHeaders.set('Cache-Control', 'public, max-age=60');
        const cacheCopy = new Response(originResponse.clone().body, { status: 200, headers: cacheHeaders });
        const putPromise = cache.put(cacheRequest, cacheCopy).catch(() => undefined);
        context.waitUntil(putPromise);
      }
    }

    return applyCors(responseFromOrigin(originResponse, meter, range ? 'BYPASS' : 'MISS', request.method !== 'HEAD'), request, env);
  } catch {
    return applyCors(jsonResponse(502, 'PRIVATE_MEDIA_ORIGIN_UNAVAILABLE', meter, 'BYPASS'), request, env);
  }
}

export default {
  fetch: handleHlsRequest,
};
