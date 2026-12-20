import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { auditLogs, refreshSessions, roles, tenants, userRoles, users } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import { env } from '../config/env.js';
import { refreshExpiryDate } from './cookies.js';
import { hashPassword, verifyPassword } from './password.js';
import { createAccessToken, createRefreshToken, hashRefreshToken } from './tokens.js';
import type { LoginInput, RegisterInput } from './validation.js';
import type { PublicUser, RoleName, SessionTokens } from './types.js';

const invalidCredentials = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
const invalidSession = () => new AppError(401, 'INVALID_REFRESH_SESSION', 'The refresh session is invalid or expired.');

function getRequestDetails(userAgent: string | undefined, ipAddress: string | undefined) {
  return {
    userAgent: userAgent?.slice(0, 500) ?? null,
    ipAddress: ipAddress?.slice(0, 45) ?? null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const value = error as { code?: string; cause?: { code?: string } };
  return value.code === '23505' || value.cause?.code === '23505';
}

function buildPublicUser(user: {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
}, roleNames: string[]): PublicUser {
  const priority: RoleName[] = ['admin', 'instructor', 'student'];
  const rolesForUser = priority.filter((role) => roleNames.includes(role));
  if (rolesForUser.length === 0) {
    throw new AppError(403, 'ROLE_NOT_ASSIGNED', 'This account does not have an active role.');
  }

  return {
    id: user.id,
    full_name: user.fullName,
    email: user.email,
    avatar_url: user.avatarUrl,
    role: rolesForUser[0] ?? 'student',
    roles: rolesForUser,
  };
}

async function loadPublicUser(userId: string, tenantId: string): Promise<PublicUser> {
  const [user] = await db
    .select({ id: users.id, fullName: users.fullName, email: users.email, avatarUrl: users.avatarUrl })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.tenantId, tenantId)))
    .limit(1);

  if (!user) throw invalidSession();

  const roleRows = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(userRoles.userId, userId), eq(userRoles.tenantId, tenantId)));

  return buildPublicUser(user, roleRows.map((row) => row.name));
}

async function findDefaultTenant() {
  const [tenant] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.slug, env.DEFAULT_TENANT_SLUG), eq(tenants.isActive, true)))
    .limit(1);

  if (!tenant) {
    throw new AppError(503, 'TENANT_UNAVAILABLE', 'The learning platform is not ready for registration.');
  }

  return tenant.id;
}

async function createSession(
  userId: string,
  tenantId: string,
  userAgent: string | undefined,
  ipAddress: string | undefined,
  familyId = randomUUID(),
): Promise<{ sessionId: string; refreshToken: string }> {
  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  const requestDetails = getRequestDetails(userAgent, ipAddress);

  await db.insert(refreshSessions).values({
    id: sessionId,
    tenantId,
    userId,
    familyId,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: refreshExpiryDate(),
    userAgent: requestDetails.userAgent,
    ipAddress: requestDetails.ipAddress,
  });

  return { sessionId, refreshToken };
}

export async function registerUser(
  input: RegisterInput,
  userAgent: string | undefined,
  ipAddress: string | undefined,
): Promise<SessionTokens> {
  const passwordHash = await hashPassword(input.password);
  const refreshToken = createRefreshToken();
  const sessionId = randomUUID();
  const familyId = randomUUID();
  const requestDetails = getRequestDetails(userAgent, ipAddress);

  try {
    const registration = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .select({ id: tenants.id })
        .from(tenants)
        .where(and(eq(tenants.slug, env.DEFAULT_TENANT_SLUG), eq(tenants.isActive, true)))
        .limit(1);
      if (!tenant) throw new AppError(503, 'TENANT_UNAVAILABLE', 'The learning platform is not ready for registration.');
      const tenantId = tenant.id;
      const [studentRole] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, 'student')).limit(1);
      if (!studentRole) throw new AppError(503, 'ROLE_UNAVAILABLE', 'The account roles have not been initialized.');
      const roleId = studentRole.id;
      const [createdUser] = await tx.insert(users).values({
        tenantId,
        fullName: input.full_name,
        email: input.email,
        passwordHash,
      }).returning({ id: users.id });

      if (!createdUser) throw new Error('User registration did not return an ID.');

      await tx.insert(userRoles).values({ tenantId, userId: createdUser.id, roleId });
      await tx.insert(refreshSessions).values({
        id: sessionId,
        tenantId,
        userId: createdUser.id,
        familyId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: refreshExpiryDate(),
        userAgent: requestDetails.userAgent,
        ipAddress: requestDetails.ipAddress,
      });
      await tx.insert(auditLogs).values({
        tenantId,
        actorId: createdUser.id,
        action: 'auth.registered',
        entity: 'user',
        entityId: createdUser.id,
        metadata: { roles: ['student'] },
      });

      return { userId: createdUser.id, tenantId };
    });

    const user = await loadPublicUser(registration.userId, registration.tenantId);
    const accessToken = await createAccessToken({ userId: registration.userId, tenantId: registration.tenantId, sessionId });
    return { accessToken, refreshToken, user };
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
    }
    throw error;
  }
}

export async function loginUser(
  input: LoginInput,
  userAgent: string | undefined,
  ipAddress: string | undefined,
): Promise<SessionTokens> {
  const tenantId = await findDefaultTenant();
  const [user] = await db
    .select({
      id: users.id,
      tenantId: users.tenantId,
      fullName: users.fullName,
      email: users.email,
      avatarUrl: users.avatarUrl,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
    })
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(sql`lower(${users.email})`, input.email)))
    .limit(1);

  const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? null);
  if (!user || !user.isActive || !passwordMatches) throw invalidCredentials();

  const publicUser = await loadPublicUser(user.id, tenantId);
  const { sessionId, refreshToken } = await createSession(user.id, tenantId, userAgent, ipAddress);
  const accessToken = await createAccessToken({ userId: user.id, tenantId, sessionId });

  return { accessToken, refreshToken, user: publicUser };
}

export async function rotateRefreshSession(refreshToken: string): Promise<SessionTokens> {
  const tokenHash = hashRefreshToken(refreshToken);
  const now = new Date();

  const result = await db.transaction(async (tx) => {
    const [session] = await tx
      .select()
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, tokenHash))
      .limit(1)
      .for('update');

    if (!session) return { ok: false as const };

    if (session.revokedAt) {
      await tx.update(refreshSessions)
        .set({ revokedAt: now })
        .where(and(
          eq(refreshSessions.tenantId, session.tenantId),
          eq(refreshSessions.familyId, session.familyId),
          isNull(refreshSessions.revokedAt),
        ));
      return { ok: false as const };
    }

    if (session.expiresAt <= now) {
      await tx.update(refreshSessions)
        .set({ revokedAt: now })
        .where(and(eq(refreshSessions.id, session.id), isNull(refreshSessions.revokedAt)));
      return { ok: false as const };
    }

    const [account] = await tx
      .select({
        id: users.id,
        tenantId: users.tenantId,
        isActive: users.isActive,
        tenantActive: tenants.isActive,
      })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(and(eq(users.id, session.userId), eq(users.tenantId, session.tenantId)))
      .limit(1);

    if (!account || !account.isActive || !account.tenantActive) {
      await tx.update(refreshSessions)
        .set({ revokedAt: now })
        .where(and(
          eq(refreshSessions.tenantId, session.tenantId),
          eq(refreshSessions.familyId, session.familyId),
          isNull(refreshSessions.revokedAt),
        ));
      return { ok: false as const };
    }

    const newRefreshToken = createRefreshToken();
    const newSessionId = randomUUID();
    await tx.insert(refreshSessions).values({
      id: newSessionId,
      tenantId: session.tenantId,
      userId: session.userId,
      familyId: session.familyId,
      tokenHash: hashRefreshToken(newRefreshToken),
      expiresAt: refreshExpiryDate(),
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
    });
    await tx.update(refreshSessions)
      .set({ revokedAt: now, lastUsedAt: now, replacedBySessionId: newSessionId })
      .where(eq(refreshSessions.id, session.id));

    return {
      ok: true as const,
      userId: account.id,
      tenantId: account.tenantId,
      sessionId: newSessionId,
      refreshToken: newRefreshToken,
    };
  });

  if (!result.ok) throw invalidSession();

  const user = await loadPublicUser(result.userId, result.tenantId);
  const accessToken = await createAccessToken({
    userId: result.userId,
    tenantId: result.tenantId,
    sessionId: result.sessionId,
  });

  return { accessToken, refreshToken: result.refreshToken, user };
}

export async function logoutRefreshSession(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;

  const now = new Date();
  await db.transaction(async (tx) => {
    const [session] = await tx
      .select({ id: refreshSessions.id, tenantId: refreshSessions.tenantId, familyId: refreshSessions.familyId })
      .from(refreshSessions)
      .where(eq(refreshSessions.tokenHash, hashRefreshToken(refreshToken)))
      .limit(1)
      .for('update');

    if (!session) return;

    await tx.update(refreshSessions)
      .set({ revokedAt: now, lastUsedAt: now })
      .where(and(
        eq(refreshSessions.tenantId, session.tenantId),
        eq(refreshSessions.familyId, session.familyId),
        isNull(refreshSessions.revokedAt),
      ));
  });
}
