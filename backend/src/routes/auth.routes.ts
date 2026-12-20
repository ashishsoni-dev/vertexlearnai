import { Router, type Request, type Response } from 'express';
import { env } from '../config/env.js';
import { clearRefreshCookie, isTrustedCookieRequest, readRefreshCookie, setRefreshCookie } from '../auth/cookies.js';
import { loginUser, logoutRefreshSession, registerUser, rotateRefreshSession } from '../auth/auth.service.js';
import type { SessionTokens } from '../auth/types.js';
import { loginSchema, registerSchema } from '../auth/validation.js';
import { requireAuth } from '../middleware/authentication.js';
import { AppError } from '../utils/app-error.js';
import { createIpRateLimit } from '../middleware/rate-limit.js';
import { getClientIp } from '../middleware/client-ip.js';

function getRequestDetails(request: Request) {
  return {
    userAgent: request.get('user-agent'),
    ipAddress: getClientIp(request),
  };
}

function ensureTrustedOrigin(request: Request): void {
  if (!isTrustedCookieRequest(request)) {
    throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Request origin is not allowed.');
  }
}

function sendTokenResponse(response: Response, result: SessionTokens, statusCode = 200): void {
  setRefreshCookie(response, result.refreshToken);
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Pragma', 'no-cache');
  response.status(statusCode).json({
    access_token: result.accessToken,
    token_type: 'Bearer',
    expires_in: env.ACCESS_TOKEN_TTL_MINUTES * 60,
    user: result.user,
  });
}

export function createAuthRouter(): Router {
  const router = Router();
  const authRateLimit = createIpRateLimit(
    10,
    'AUTH_RATE_LIMITED',
    'Too many authentication attempts. Please try again later.',
  );

  router.post('/register', authRateLimit, async (request, response) => {
    ensureTrustedOrigin(request);
    const input = registerSchema.parse(request.body);
    const details = getRequestDetails(request);
    const result = await registerUser(input, details.userAgent, details.ipAddress);
    sendTokenResponse(response, result, 201);
  });

  router.post('/login', authRateLimit, async (request, response) => {
    ensureTrustedOrigin(request);
    const input = loginSchema.parse(request.body);
    const details = getRequestDetails(request);
    const result = await loginUser(input, details.userAgent, details.ipAddress);
    sendTokenResponse(response, result);
  });

  router.post('/refresh', authRateLimit, async (request, response) => {
    ensureTrustedOrigin(request);
    const refreshToken = readRefreshCookie(request);
    if (!refreshToken) {
      clearRefreshCookie(response);
      throw new AppError(401, 'INVALID_REFRESH_SESSION', 'The refresh session is invalid or expired.');
    }

    try {
      const result = await rotateRefreshSession(refreshToken);
      sendTokenResponse(response, result);
    } catch (error) {
      if (error instanceof AppError && error.statusCode === 401) clearRefreshCookie(response);
      throw error;
    }
  });

  router.post('/logout', authRateLimit, async (request, response) => {
    ensureTrustedOrigin(request);
    await logoutRefreshSession(readRefreshCookie(request));
    clearRefreshCookie(response);
    response.status(204).end();
  });

  router.get('/me', requireAuth, (request, response) => {
    const user = request.auth;
    if (!user) throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication is required.');

    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json({
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        avatar_url: user.avatar_url,
        role: user.role,
        roles: user.roles,
      },
    });
  });

  return router;
}
