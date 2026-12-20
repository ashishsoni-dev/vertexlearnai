import { and, count, desc, eq, exists, ilike, inArray, isNull, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { auditLogs, courses, refreshSessions, roles, tenants, userRoles, users } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';
import type { AdminUserQuery } from './validation.js';

function notFound(): AppError {
  return new AppError(404, 'RESOURCE_NOT_FOUND', 'The requested user was not found.');
}

function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

async function getRoleNames(tenantId: string, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, string[]>();
  const rows = await db.select({ userId: userRoles.userId, roleName: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(userRoles.tenantId, tenantId), inArray(userRoles.userId, userIds)));
  const roleMap = new Map<string, string[]>();
  for (const row of rows) {
    const current = roleMap.get(row.userId) ?? [];
    current.push(row.roleName);
    roleMap.set(row.userId, current);
  }
  const priority = ['admin', 'instructor', 'student'];
  for (const [userId, names] of roleMap) {
    roleMap.set(userId, priority.filter((role) => names.includes(role)));
  }
  return roleMap;
}

export async function listAdminUsers(tenantId: string, input: AdminUserQuery) {
  const conditions: SQL[] = [eq(users.tenantId, tenantId)];
  if (input.status === 'active') conditions.push(eq(users.isActive, true));
  if (input.status === 'suspended') conditions.push(eq(users.isActive, false));
  if (input.q) {
    const search = `%${input.q.replace(/[\\%_]/g, '\\$&')}%`;
    const searchCondition = sql`(${ilike(users.fullName, search)} OR ${ilike(users.email, search)})`;
    conditions.push(searchCondition);
  }
  if (input.role) {
    const roleAssignment = db.select({ userId: userRoles.userId })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(
        eq(userRoles.tenantId, tenantId),
        eq(userRoles.userId, users.id),
        eq(roles.name, input.role),
      ));
    conditions.push(exists(roleAssignment));
  }

  const where = and(...conditions);
  const total = (await db.select({ total: count() }).from(users).where(where))[0]?.total ?? 0;
  const rows = await db.select({
    id: users.id,
    fullName: users.fullName,
    email: users.email,
    isActive: users.isActive,
    createdAt: users.createdAt,
  })
    .from(users)
    .where(where)
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(input.limit)
    .offset((input.page - 1) * input.limit);

  const roleMap = await getRoleNames(tenantId, rows.map((row) => row.id));
  const instructorIds = rows.filter((row) => roleMap.get(row.id)?.includes('instructor')).map((row) => row.id);
  const courseCounts = new Map<string, number>();
  if (instructorIds.length > 0) {
    const courseRows = await db.select({ instructorId: courses.instructorId, total: count() })
      .from(courses)
      .where(and(eq(courses.tenantId, tenantId), inArray(courses.instructorId, instructorIds)))
      .groupBy(courses.instructorId);
    for (const row of courseRows) courseCounts.set(row.instructorId, row.total);
  }

  return {
    users: rows.map((row) => ({
      id: row.id,
      full_name: row.fullName,
      email: row.email,
      status: row.isActive ? 'active' : 'suspended',
      roles: roleMap.get(row.id) ?? [],
      course_count: courseCounts.get(row.id) ?? 0,
      joined_at: row.createdAt.toISOString(),
    })),
    pagination: {
      page: input.page,
      limit: input.limit,
      total,
      total_pages: Math.ceil(total / input.limit),
    },
  };
}


export async function updateUserRole(
  tenantId: string,
  targetUserId: string,
  actorId: string,
  roleName: 'student' | 'instructor' | 'admin',
  action: 'assign' | 'revoke',
) {
  await db.transaction(async (tx) => {
    const [tenant] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).for('update').limit(1);
    if (!tenant) throw notFound();

    const [target] = await tx.select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.id, targetUserId)))
      .for('update')
      .limit(1);
    if (!target) throw notFound();

    const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
    if (!role) throw new AppError(500, 'ROLE_NOT_CONFIGURED', 'The requested role is not configured.');

    const [existing] = await tx.select({ userId: userRoles.userId })
      .from(userRoles)
      .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.userId, targetUserId), eq(userRoles.roleId, role.id)))
      .limit(1);

    if (action === 'assign' && !existing) {
      await tx.insert(userRoles).values({ tenantId, userId: targetUserId, roleId: role.id });
    } else if (action === 'revoke' && existing) {
      if (roleName === 'admin' && target.isActive) {
        const adminCount = await tx.select({ total: sql<number>`count(distinct ${users.id})::int` })
          .from(users)
          .innerJoin(userRoles, and(eq(userRoles.tenantId, users.tenantId), eq(userRoles.userId, users.id)))
          .innerJoin(roles, eq(roles.id, userRoles.roleId))
          .where(and(eq(users.tenantId, tenantId), eq(users.isActive, true), eq(roles.name, 'admin')));
        if ((adminCount[0]?.total ?? 0) <= 1) {
          throw conflict('FINAL_ACTIVE_ADMIN', 'The final active Admin role cannot be revoked.');
        }
      }

      const currentRoles = await tx.select({ roleId: userRoles.roleId })
        .from(userRoles)
        .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.userId, targetUserId)));
      if (currentRoles.length <= 1) {
        throw conflict('LAST_ROLE_CANNOT_BE_REVOKED', 'A user must retain at least one role.');
      }
      await tx.delete(userRoles).where(and(
        eq(userRoles.tenantId, tenantId),
        eq(userRoles.userId, targetUserId),
        eq(userRoles.roleId, role.id),
      ));
    } else {
      return;
    }

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: action === 'assign' ? 'user.role_assigned' : 'user.role_revoked',
      entity: 'user',
      entityId: targetUserId,
      metadata: { role: roleName },
    });
  });

  return { user_id: targetUserId, roles: await getRoleNames(tenantId, [targetUserId]).then((map) => map.get(targetUserId) ?? []) };
}

export async function setUserSuspended(
  tenantId: string,
  targetUserId: string,
  actorId: string,
  suspended: boolean,
) {
  await db.transaction(async (tx) => {
    const [tenant] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).for('update').limit(1);
    if (!tenant) throw notFound();

    const [target] = await tx.select({ id: users.id, isActive: users.isActive })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), eq(users.id, targetUserId)))
      .for('update')
      .limit(1);
    if (!target) throw notFound();
    if (target.isActive === !suspended) return;

    if (suspended) {
      const [adminRole] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, 'admin')).limit(1);
      if (adminRole) {
        const [targetIsAdmin] = await tx.select({ userId: userRoles.userId })
          .from(userRoles)
          .where(and(eq(userRoles.tenantId, tenantId), eq(userRoles.userId, targetUserId), eq(userRoles.roleId, adminRole.id)))
          .limit(1);
        if (targetIsAdmin) {
          const adminCount = await tx.select({ total: sql<number>`count(distinct ${users.id})::int` })
            .from(users)
            .innerJoin(userRoles, and(eq(userRoles.tenantId, users.tenantId), eq(userRoles.userId, users.id)))
            .innerJoin(roles, eq(roles.id, userRoles.roleId))
            .where(and(eq(users.tenantId, tenantId), eq(users.isActive, true), eq(roles.name, 'admin')));
          if ((adminCount[0]?.total ?? 0) <= 1) {
            throw conflict('FINAL_ACTIVE_ADMIN', 'The final active Admin account cannot be suspended.');
          }
        }
      }

      await tx.update(users).set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(users.tenantId, tenantId), eq(users.id, targetUserId)));
      await tx.update(refreshSessions).set({ revokedAt: new Date() })
        .where(and(eq(refreshSessions.tenantId, tenantId), eq(refreshSessions.userId, targetUserId), isNull(refreshSessions.revokedAt)));
    } else {
      await tx.update(users).set({ isActive: true, updatedAt: new Date() })
        .where(and(eq(users.tenantId, tenantId), eq(users.id, targetUserId)));
    }

    await tx.insert(auditLogs).values({
      tenantId,
      actorId,
      action: suspended ? 'user.suspended' : 'user.activated',
      entity: 'user',
      entityId: targetUserId,
      metadata: { suspended },
    });
  });

  return { user_id: targetUserId, status: suspended ? 'suspended' : 'active' };
}
