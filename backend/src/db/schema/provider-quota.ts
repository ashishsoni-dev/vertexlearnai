import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/** Provider-side quota units tracked independently for each rolling window. */
export const providerQuotaMetricEnum = pgEnum('ai_provider_quota_metric', [
  'rpm',
  'tpm',
  'rpd',
]);

export const providerQuotaReservationStatusEnum = pgEnum(
  'ai_provider_quota_reservation_status',
  ['reserved', 'settled', 'unknown'],
);

/**
 * Durable, atomic provider quota counters. These rows are keyed by quota scope,
 * provider, model, metric and window. Redis is deliberately not the system of record.
 */
export const providerQuotaBuckets = pgTable('provider_quota_buckets', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: varchar('provider', { length: 32 }).notNull(),
  modelId: varchar('model_id', { length: 100 }).notNull(),
  scopeKey: varchar('scope_key', { length: 128 }).notNull(),
  metric: providerQuotaMetricEnum('metric').notNull(),
  windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
  windowEnd: timestamp('window_end', { withTimezone: true }).notNull(),
  limitUnits: bigint('limit_units', { mode: 'number' }).notNull(),
  warningUnits: bigint('warning_units', { mode: 'number' }).notNull(),
  hardStopUnits: bigint('hard_stop_units', { mode: 'number' }).notNull(),
  usedUnits: bigint('used_units', { mode: 'number' }).notNull().default(0),
  reservedUnits: bigint('reserved_units', { mode: 'number' }).notNull().default(0),
  policyFingerprint: varchar('policy_fingerprint', { length: 64 }).notNull(),
  policyVerifiedAt: timestamp('policy_verified_at', { withTimezone: true }).notNull(),
  policyValidUntil: timestamp('policy_valid_until', { withTimezone: true }).notNull(),
  sourceLabel: varchar('source_label', { length: 160 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique('provider_quota_bucket_scope_window_unique').on(
    table.provider,
    table.modelId,
    table.scopeKey,
    table.metric,
    table.windowStart,
  ),
  check('provider_quota_bucket_window_check', sql`${table.windowEnd} > ${table.windowStart}`),
  check('provider_quota_bucket_limit_check', sql`${table.limitUnits} > 0 AND ${table.warningUnits} > 0 AND ${table.hardStopUnits} > 0 AND ${table.warningUnits} < ${table.hardStopUnits} AND ${table.hardStopUnits} <= ${table.limitUnits}`),
  check('provider_quota_bucket_usage_check', sql`${table.usedUnits} >= 0 AND ${table.reservedUnits} >= 0`),
  check('provider_quota_bucket_fingerprint_check', sql`length(${table.policyFingerprint}) = 64`),
  check('provider_quota_bucket_policy_window_check', sql`${table.policyValidUntil} > ${table.policyVerifiedAt}`),
  index('provider_quota_bucket_scope_model_idx').on(
    table.scopeKey,
    table.provider,
    table.modelId,
    table.windowStart,
  ),
]);

/**
 * One row per provider attempt. A stuck `reserved` row is intentionally not
 * auto-released: an interrupted process cannot know whether the provider saw
 * the request, so the quota remains conservatively reserved until window expiry
 * or explicit operator reconciliation.
 */
export const providerQuotaReservations = pgTable('provider_quota_reservations', {
  id: uuid('id').defaultRandom().primaryKey(),
  idempotencyKey: varchar('idempotency_key', { length: 240 }).notNull(),
  provider: varchar('provider', { length: 32 }).notNull(),
  modelId: varchar('model_id', { length: 100 }).notNull(),
  scopeKey: varchar('scope_key', { length: 128 }).notNull(),
  rpmBucketId: uuid('rpm_bucket_id').notNull(),
  tpmBucketId: uuid('tpm_bucket_id').notNull(),
  rpdBucketId: uuid('rpd_bucket_id').notNull(),
  estimatedInputTokens: bigint('estimated_input_tokens', { mode: 'number' }).notNull(),
  actualInputTokens: bigint('actual_input_tokens', { mode: 'number' }),
  status: providerQuotaReservationStatusEnum('status').notNull().default('reserved'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  settledAt: timestamp('settled_at', { withTimezone: true }),
}, (table) => [
  unique('provider_quota_reservation_idempotency_unique').on(table.idempotencyKey),
  foreignKey({
    name: 'provider_quota_reservation_rpm_bucket_fk',
    columns: [table.rpmBucketId],
    foreignColumns: [providerQuotaBuckets.id],
  }).onDelete('restrict'),
  foreignKey({
    name: 'provider_quota_reservation_tpm_bucket_fk',
    columns: [table.tpmBucketId],
    foreignColumns: [providerQuotaBuckets.id],
  }).onDelete('restrict'),
  foreignKey({
    name: 'provider_quota_reservation_rpd_bucket_fk',
    columns: [table.rpdBucketId],
    foreignColumns: [providerQuotaBuckets.id],
  }).onDelete('restrict'),
  check('provider_quota_reservation_tokens_check', sql`${table.estimatedInputTokens} > 0 AND (${table.actualInputTokens} IS NULL OR ${table.actualInputTokens} >= 0)`),
  check('provider_quota_reservation_state_check', sql`(${table.status} = 'reserved' AND ${table.settledAt} IS NULL AND ${table.actualInputTokens} IS NULL) OR (${table.status} IN ('settled', 'unknown') AND ${table.settledAt} IS NOT NULL)`),
  index('provider_quota_reservation_model_status_idx').on(
    table.scopeKey,
    table.provider,
    table.modelId,
    table.status,
    table.createdAt,
  ),
]);
