import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { payments } from '../db/schema/index.js';
import { AppError } from '../utils/app-error.js';

export interface PaymentRevenueSummary {
  status: 'available' | 'unavailable';
  total_amount: string | null;
  successful_payment_count: number;
}

/**
 * Sums only genuine successful payment rows for the requested tenant.
 * Failed/refunded rows and records belonging to another tenant are excluded.
 * Decimal values stay strings so JavaScript floating-point rounding cannot
 * change financial totals. An empty result is unavailable, not zero revenue.
 *
 * No public route writes payment records. A future, separately approved
 * provider integration must verify a transaction before inserting a row; this
 * query treats the persisted success status as the trusted source of truth.
 */
export async function getSuccessfulPaymentRevenue(tenantId: string): Promise<PaymentRevenueSummary> {
  const [summary] = await db
    .select({
      successfulPaymentCount: count(payments.id),
      totalAmount: sql<string | null>`sum(${payments.amount})::text`,
    })
    .from(payments)
    .where(and(
      eq(payments.tenantId, tenantId),
      eq(payments.status, 'success'),
    ));

  const successfulPaymentCount = summary?.successfulPaymentCount ?? 0;
  if (successfulPaymentCount === 0 || !summary?.totalAmount) {
    return {
      status: 'unavailable',
      total_amount: null,
      successful_payment_count: 0,
    };
  }

  return {
    status: 'available',
    total_amount: summary.totalAmount,
    successful_payment_count: successfulPaymentCount,
  };
}

/**
 * GAP-09 remains open for the complete dashboard metric definitions.
 * The Admin overview therefore stays unavailable until those definitions
 * (including reporting windows and currency) are approved.
 */
export function analyticsDefinitionsPending(): never {
  throw new AppError(
    503,
    'ANALYTICS_DEFINITION_PENDING',
    'Analytics are unavailable until the reporting formulas, time window, timezone and denominators are approved.',
  );
}
