import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { validateP4Environment } from './p4-safety-guard.js';

const EXPECTED_BASE_URL = 'http://127.0.0.1:4000';
const CATALOG_PATH = '/api/v1/courses?page=1&limit=12&sort=newest';
const MINIMUM_APPROVED_COURSES = 120;
// Different page size keeps the dataset preflight from warming the exact key measured by the scenario.
const PREFLIGHT_CATALOG_PATH = '/api/v1/courses?page=1&limit=11&sort=newest';
const catalogDuration = new Trend('catalog_duration_ms', true);
const catalogInvalidResponses = new Counter('catalog_invalid_responses');
const catalogTotalCourses = new Trend('catalog_total_courses');

// This pure validator is also exercised by Node's test runner. It runs during
// k6 initialization, before setup() or any HTTP request can execute.
validateP4Environment(__ENV);

export const options = {
  scenarios: {
    public_catalog_100_vus: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: 100 },
        { duration: '60s', target: 100 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300'],
    catalog_duration_ms: ['p(95)<300'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export function setup() {
  const response = http.get(`${EXPECTED_BASE_URL}/api/v1/ready`, {
    headers: { Accept: 'application/json' },
    timeout: '5s',
    tags: { phase: 'preflight' },
  });

  let ready = false;
  try {
    const body = response.json();
    ready = response.status === 200 &&
      body?.status === 'ready' &&
      body?.dependencies?.postgres === 'ok' &&
      body?.dependencies?.redis === 'ok';
  } catch {
    ready = false;
  }

  if (!ready) {
    throw new Error(`Local P4 API readiness check failed (HTTP ${response.status}). No load test was started.`);
  }

  const catalog = http.get(`${EXPECTED_BASE_URL}${PREFLIGHT_CATALOG_PATH}`, {
    headers: { Accept: 'application/json' },
    timeout: '5s',
    tags: { phase: 'dataset-preflight', endpoint: 'public-catalog' },
  });
  let approvedCourseCount = null;
  try {
    const body = catalog.json();
    if (catalog.status === 200 && Number.isInteger(body?.pagination?.total)) {
      approvedCourseCount = body.pagination.total;
    }
  } catch {
    approvedCourseCount = null;
  }

  if (approvedCourseCount === null || approvedCourseCount < MINIMUM_APPROVED_COURSES) {
    throw new Error(
      `The isolated catalogue contains ${approvedCourseCount ?? 'an unknown number of'} approved courses; ` +
      `at least ${MINIMUM_APPROVED_COURSES} synthetic fixture courses are required. No load test was started. ` +
      'Run the guarded db:seed:load-fixture command first.',
    );
  }

  return { startedAt: new Date().toISOString(), approvedCourseCount };
}

export default function () {
  // Use the standard public catalogue query so every VU exercises the same
  // production-shaped cache key; this creates at most one catalog cache entry.
  const response = http.get(`${EXPECTED_BASE_URL}${CATALOG_PATH}`, {
    headers: { Accept: 'application/json' },
    timeout: '10s',
    tags: { endpoint: 'public-catalog', method: 'GET' },
  });

  catalogDuration.add(response.timings.duration);
  const valid = check(response, {
    'catalog returns HTTP 200': (r) => r.status === 200,
    'catalog returns JSON': (r) => String(r.headers['Content-Type'] || '').includes('application/json'),
    'catalog response has courses and pagination': (r) => {
      try {
        const body = r.json();
        const validShape = Array.isArray(body?.courses) &&
          body?.pagination?.page === 1 &&
          body?.pagination?.limit === 12 &&
          Number.isInteger(body?.pagination?.total);
        if (validShape) catalogTotalCourses.add(body.pagination.total);
        return validShape;
      } catch {
        return false;
      }
    },
  });

  if (!valid) catalogInvalidResponses.add(1);
  sleep(1);
}

export function handleSummary(data) {
  const duration = data.metrics.http_req_duration?.values || {};
  const catalogLatency = data.metrics.catalog_duration_ms?.values || {};
  const failed = data.metrics.http_req_failed?.values?.rate ?? null;
  const checkRate = data.metrics.checks?.values?.rate ?? null;
  const report = {
    test: 'P4-7F local public course catalog load test',
    environment: 'local isolated P4 test environment; no production/provider traffic',
    target: EXPECTED_BASE_URL,
    scenario: { peakVirtualUsers: 100, rampUpSeconds: 20, steadyStateSeconds: 60, rampDownSeconds: 10 },
    endpoint: `GET ${CATALOG_PATH}`,
    dataset: {
      minimumApprovedCoursesRequired: MINIMUM_APPROVED_COURSES,
      approvedPublicCoursesObserved: data.metrics.catalog_total_courses?.values?.max ?? null,
      fixtureDatasetPreflight: 'passed',
      preflightQuery: `GET ${PREFLIGHT_CATALOG_PATH}`,
      measuredQueryPreflightUsesDifferentCacheKey: true,
    },
    requests: data.metrics.http_reqs?.values?.count ?? null,
    iterations: data.metrics.iterations?.values?.count ?? null,
    maxVirtualUsers: data.metrics.vus_max?.values?.max ?? null,
    latencyMs: {
      allHttpRequests: {
        p50: duration.med ?? null,
        p95: duration['p(95)'] ?? null,
        p99: duration['p(99)'] ?? null,
        average: duration.avg ?? null,
        min: duration.min ?? null,
        max: duration.max ?? null,
      },
      measuredCatalogEndpoint: {
        p50: catalogLatency.med ?? null,
        p95: catalogLatency['p(95)'] ?? null,
        p99: catalogLatency['p(99)'] ?? null,
        average: catalogLatency.avg ?? null,
        min: catalogLatency.min ?? null,
        max: catalogLatency.max ?? null,
      },
    },
    httpFailureRatePercent: failed === null ? null : Number((failed * 100).toFixed(3)),
    checkPassRatePercent: checkRate === null ? null : Number((checkRate * 100).toFixed(3)),
    invalidCatalogResponses: data.metrics.catalog_invalid_responses?.values?.count ?? 0,
    thresholds: {
      nonAiApiP95Under300ms: catalogLatency['p(95)'] !== undefined ? catalogLatency['p(95)'] < 300 : null,
      httpFailureRateUnder1Percent: failed !== null ? failed < 0.01 : null,
      checksPassAbove99Percent: checkRate !== null ? checkRate > 0.99 : null,
    },
    cacheProfile: 'Repeated identical measured query; the first measured request may be cold and subsequent requests may be served from the warmed application cache. This is not a cold-cache benchmark.',
    durationMs: data.state?.testRunDurationMs ?? null,
    note: 'Local laptop measurements are environment-specific and are not production capacity certification. Endpoint latency is reported from catalog_duration_ms, not inferred from unrelated preflight/readiness requests.',
  };

  const output = `${JSON.stringify(report, null, 2)}\n`;
  return {
    stdout: output,
    'P4-7-k6-summary.json': output,
  };
}
