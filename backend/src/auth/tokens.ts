import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';

const JWT_ISSUER = 'vertexlearn-ai-api';
const JWT_AUDIENCE = 'vertexlearn-ai-client';
const JWT_KEY = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export interface AccessTokenData {
  userId: string;
  tenantId: string;
  sessionId: string;
}

export interface VerifiedAccessToken extends AccessTokenData {
  tokenId: string;
}

export async function createAccessToken(data: AccessTokenData): Promise<string> {
  return new SignJWT({ tenant_id: data.tenantId, session_id: data.sessionId, token_use: 'access' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setSubject(data.userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`)
    .sign(JWT_KEY);
}

export async function verifyAccessToken(token: string): Promise<VerifiedAccessToken | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_KEY, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      clockTolerance: 5,
    });

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.tenant_id !== 'string' ||
      typeof payload.session_id !== 'string' ||
      payload.token_use !== 'access' ||
      typeof payload.jti !== 'string'
    ) {
      return null;
    }

    return {
      userId: payload.sub,
      tenantId: payload.tenant_id,
      sessionId: payload.session_id,
      tokenId: payload.jti,
    };
  } catch {
    return null;
  }
}

export function createRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
