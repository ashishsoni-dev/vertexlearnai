import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 30 }).notNull(),
  description: varchar('description', { length: 180 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('roles_name_unique').on(table.name),
]);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  fullName: varchar('full_name', { length: 150 }).notNull(),
  email: varchar('email', { length: 180 }).notNull(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  avatarUrl: varchar('avatar_url', { length: 2048 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('users_tenant_email_unique').on(table.tenantId, sql`lower(${table.email})`),
  unique('users_tenant_id_unique').on(table.tenantId, table.id),
  index('users_tenant_active_idx').on(table.tenantId, table.isActive),
]);

export const userRoles = pgTable('user_roles', {
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  roleId: uuid('role_id').notNull().references(() => roles.id),
  assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.userId, table.roleId] }),
  foreignKey({
    name: 'user_roles_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }).onDelete('cascade'),
  index('user_roles_role_idx').on(table.roleId),
]);

export const refreshSessions = pgTable('refresh_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull(),
  userId: uuid('user_id').notNull(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  familyId: uuid('family_id').defaultRandom().notNull(),
  replacedBySessionId: uuid('replaced_by_session_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  userAgent: varchar('user_agent', { length: 500 }),
  ipAddress: varchar('ip_address', { length: 45 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('refresh_sessions_token_hash_unique').on(table.tokenHash),
  unique('refresh_sessions_tenant_id_unique').on(table.tenantId, table.id),
  foreignKey({
    name: 'refresh_sessions_tenant_user_fk',
    columns: [table.tenantId, table.userId],
    foreignColumns: [users.tenantId, users.id],
  }).onDelete('cascade'),
  foreignKey({
    name: 'refresh_sessions_replaced_by_fk',
    columns: [table.tenantId, table.replacedBySessionId],
    foreignColumns: [table.tenantId, table.id],
  }),
  index('refresh_sessions_user_expiry_idx').on(table.tenantId, table.userId, table.expiresAt),
  index('refresh_sessions_family_idx').on(table.tenantId, table.familyId),
  index('refresh_sessions_active_idx').on(table.tenantId, table.userId, table.revokedAt),
]);
