import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const PLAYBACK_TOKEN_AUDIENCE = 'vertexlearn-hls';
export const PLAYBACK_TOKEN_TTL_SECONDS = 180;

export interface PlaybackTokenClaims {
  aud: typeof PLAYBACK_TOKEN_AUDIENCE;
  scope: 'media:read';
  sub: string;
  tenant_id: string;
  course_id: string;
  lecture_id: string;
  iat: number;
  exp: number;
  jti: string;
}

function encode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function signature(secret: string, payload: string): Buffer {
  return createHmac('sha256', secret).update(payload).digest();
}

/** Decode only canonical, unpadded base64url strings. Buffer.from() alone
 * accepts non-canonical trailing bits, which can make altered signatures
 * decode to the same bytes as the original signature. */
function decodeCanonicalBase64Url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  return decoded.toString('base64url') === value ? decoded : null;
}

export function isValidPlaybackTokenSecret(secret: string | undefined): secret is string {
  return typeof secret === 'string'
    && secret.trim() === secret
    && Buffer.byteLength(secret, 'utf8') >= 32
    && !/replace|change-me|placeholder/i.test(secret);
}

export function createPlaybackToken(
  input: Omit<PlaybackTokenClaims, 'aud' | 'scope' | 'iat' | 'exp' | 'jti'>,
  secret: string,
  nowMs = Date.now(),
): { token: string; claims: PlaybackTokenClaims } {
  if (!isValidPlaybackTokenSecret(secret)) throw new Error('Playback signing secret is not configured safely.');
  const issuedAt = Math.floor(nowMs / 1000);
  const claims: PlaybackTokenClaims = {
    ...input,
    aud: PLAYBACK_TOKEN_AUDIENCE,
    scope: 'media:read',
    iat: issuedAt,
    exp: issuedAt + PLAYBACK_TOKEN_TTL_SECONDS,
    jti: randomUUID(),
  };
  const payload = encode(JSON.stringify(claims));
  const token = `${payload}.${signature(secret, payload).toString('base64url')}`;
  return { token, claims };
}

export function verifyPlaybackToken(
  token: string,
  secret: string,
  nowMs = Date.now(),
): PlaybackTokenClaims | null {
  if (!isValidPlaybackTokenSecret(secret)) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [payload, signatureText] = parts;
  const payloadBytes = decodeCanonicalBase64Url(payload);
  const suppliedSignature = decodeCanonicalBase64Url(signatureText);
  if (!payloadBytes || !suppliedSignature) return null;

  let claims: unknown;
  try {
    const expectedSignature = signature(secret, payload);
    if (suppliedSignature.length !== expectedSignature.length || !timingSafeEqual(suppliedSignature, expectedSignature)) {
      return null;
    }
    claims = JSON.parse(payloadBytes.toString('utf8')) as unknown;
  } catch {
    return null;
  }

  if (!claims || typeof claims !== 'object') return null;
  const value = claims as Record<string, unknown>;
  const requiredUuid = (candidate: unknown) => typeof candidate === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate);
  const now = Math.floor(nowMs / 1000);

  if (
    value.aud !== PLAYBACK_TOKEN_AUDIENCE
    || value.scope !== 'media:read'
    || !requiredUuid(value.sub)
    || !requiredUuid(value.tenant_id)
    || !requiredUuid(value.course_id)
    || !requiredUuid(value.lecture_id)
    || !requiredUuid(value.jti)
    || typeof value.iat !== 'number'
    || !Number.isSafeInteger(value.iat)
    || typeof value.exp !== 'number'
    || !Number.isSafeInteger(value.exp)
    || value.iat > now + 30
    || value.exp <= now
    || value.exp <= value.iat
    || value.exp - value.iat > PLAYBACK_TOKEN_TTL_SECONDS
  ) {
    return null;
  }

  return value as unknown as PlaybackTokenClaims;
}
