import { foreignKey, index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './identity.js';
import { tenants } from './tenants.js';

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  actorId: uuid('actor_id'),
  action: varchar('action', { length: 100 }).notNull(),
  entity: varchar('entity', { length: 80 }).notNull(),
  entityId: uuid('entity_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({
    name: 'audit_logs_tenant_actor_fk',
    columns: [table.tenantId, table.actorId],
    foreignColumns: [users.tenantId, users.id],
  }),
  index('audit_logs_tenant_created_idx').on(table.tenantId, table.createdAt),
  index('audit_logs_actor_created_idx').on(table.tenantId, table.actorId, table.createdAt),
  index('audit_logs_entity_idx').on(table.tenantId, table.entity, table.entityId),
]);
