export interface MeterTransaction {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export interface MeterStorage {
  transaction<T>(operation: (transaction: MeterTransaction) => Promise<T>): Promise<T>;
}

export interface MeterState {
  storage: MeterStorage;
}

export interface MeterEnvironment {
  VERIFIED_INVOCATION_LIMIT?: string;
  VERIFIED_USAGE_PERIOD_ID?: string;
  VERIFIED_INVOCATION_BASELINE?: string;
}

export interface MeterDecision {
  allowed: boolean;
  warning: boolean;
  count: number;
  limit: number;
  period: string;
  baseline: number;
}

export function evaluateInvocationCount(count: number, limit: number, period: string, baseline: number): MeterDecision | null {
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(limit) || limit < 1
    || !Number.isSafeInteger(baseline) || baseline < 0 || baseline > limit
    || !period.trim() || period.length > 128) return null;
  const warningAt = Math.ceil(limit * 0.5);
  const stopAt = Math.ceil(limit * 0.6);
  return {
    allowed: count < stopAt,
    warning: count >= warningAt,
    count,
    limit,
    period,
    baseline,
  };
}

/**
 * Durable Object period-scoped counter. The transaction makes reservations
 * atomic across concurrent Worker requests. The verified baseline carries
 * account usage already present when this ledger starts or the period rolls.
 */
export class InvocationMeter {
  constructor(
    private readonly state: MeterState,
    private readonly environment: MeterEnvironment,
  ) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return Response.json({ error: 'METHOD_NOT_ALLOWED' }, { status: 405 });

    const limitText = this.environment.VERIFIED_INVOCATION_LIMIT?.trim() ?? '';
    const period = this.environment.VERIFIED_USAGE_PERIOD_ID?.trim() ?? '';
    const baselineText = this.environment.VERIFIED_INVOCATION_BASELINE?.trim() ?? '';
    const limit = Number(limitText);
    const baseline = Number(baselineText);
    if (!/^[1-9]\d*$/.test(limitText) || !Number.isSafeInteger(limit) || !period || period.length > 128
      || !/^\d+$/.test(baselineText) || !Number.isSafeInteger(baseline) || baseline < 0 || baseline > limit) {
      return Response.json({ error: 'QUOTA_CONFIGURATION_UNAVAILABLE' }, { status: 503 });
    }
    try {
      const count = await this.state.storage.transaction(async (transaction) => {
        const stateKey = 'worker-invocation-usage';
        const previous = await transaction.get<{ period: string; count: number }>(stateKey);
        if (previous !== undefined && (
          !previous
          || typeof previous !== 'object'
          || typeof previous.period !== 'string'
          || !Number.isSafeInteger(previous.count)
          || previous.count < 0
        )) throw new Error('Stored invocation meter state is invalid.');
        const priorCount = previous?.period === period ? Math.max(previous.count, baseline) : baseline;
        const next = priorCount + 1;
        await transaction.put(stateKey, { period, count: next });
        return next;
      });

      const decision = evaluateInvocationCount(count, limit, period, baseline);
      if (!decision) return Response.json({ error: 'QUOTA_STATE_INVALID' }, { status: 503 });
      return Response.json(decision, { status: 200 });
    } catch {
      return Response.json({ error: 'QUOTA_STATE_UNAVAILABLE' }, { status: 503 });
    }
  }
}
