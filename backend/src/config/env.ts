import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().trim().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly']).default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
    DATABASE_URL: z
      .string()
      .url()
      .refine((value) => /^postgres(ql)?:\/\//i.test(value), 'must use the postgres:// or postgresql:// protocol')
      .default('postgresql://vertexlearn_dev:vertexlearn_local_only@127.0.0.1:5432/vertexlearn_dev'),
    REDIS_URL: z
      .string()
      .url()
      .refine((value) => /^rediss?:\/\//i.test(value), 'must use the redis:// or rediss:// protocol')
      .default('redis://127.0.0.1:6379'),
    AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8100'),
    AI_INTERNAL_SERVICE_TOKEN: z.string().trim().min(32).max(512)
      .refine((value) => !/replace|change-me|placeholder/i.test(value), 'must be a unique secret')
      .optional(),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(25_000).default(20_000),
    MAIL_SMTP_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
    MAIL_SMTP_HOST: z.string().trim().min(1).max(253).default('127.0.0.1'),
    MAIL_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    MAIL_SMTP_AUTH_METHOD: z.enum(['none', 'oauth2', 'app_password']).default('none'),
    MAIL_SMTP_USER: z.string().trim().email().max(180).optional(),
    MAIL_SMTP_PASSWORD: z.string().min(1).max(512).refine((value) => value.trim().length > 0, 'must not be blank').optional(),
    MAIL_SMTP_OAUTH_CLIENT_ID: z.string().trim().min(1).max(512).optional(),
    MAIL_SMTP_OAUTH_CLIENT_SECRET: z.string().min(1).max(512).refine((value) => value.trim().length > 0, 'must not be blank').optional(),
    MAIL_SMTP_OAUTH_REFRESH_TOKEN: z.string().min(1).max(2048).refine((value) => value.trim().length > 0, 'must not be blank').optional(),
    MAIL_FROM: z.string().email().max(180).default('no-reply@vertexlearn.local'),
    JWT_ACCESS_SECRET: z.string().min(32).max(256).refine((value) => !/replace|change-me|placeholder/i.test(value), 'must be replaced with a random secret'),
    MEDIA_PLAYBACK_TOKEN_SECRET: z.string().trim().min(32).max(512)
      .refine((value) => !/replace|change-me|placeholder/i.test(value), 'must be a unique secret')
      .optional(),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    DEFAULT_TENANT_SLUG: z.string().trim().min(1).max(120).default('vertexlearn-ai'),
    ADMIN_BOOTSTRAP_NAME: z.string().trim().min(2).max(150).optional(),
    ADMIN_BOOTSTRAP_EMAIL: z.string().trim().email().max(180).optional(),
    ADMIN_BOOTSTRAP_PASSWORD: z.string().min(12).max(72)
      .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'must not exceed 72 UTF-8 bytes')
      .refine((value) => !/replace|change-me|placeholder/i.test(value), 'must be replaced with a unique password')
      .optional(),
  })
  .superRefine((values, context) => {
    if (values.CORS_ORIGINS.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'must contain at least one permitted origin',
      });
    }

    try {
      const aiServiceUrl = new URL(values.AI_SERVICE_URL);
      const hasForbiddenUrlParts = Boolean(
        aiServiceUrl.username || aiServiceUrl.password || aiServiceUrl.search || aiServiceUrl.hash ||
        (aiServiceUrl.pathname !== '/' && aiServiceUrl.pathname !== '')
      );
      const allowedDevelopmentOrigin =
        (aiServiceUrl.protocol === 'http:' || aiServiceUrl.protocol === 'https:') &&
        ['127.0.0.1', 'localhost', '[::1]'].includes(aiServiceUrl.hostname) &&
        !hasForbiddenUrlParts;
      const allowedProductionHost = [
        'ai-service',
        'natural-miracle.railway.internal',
      ].includes(aiServiceUrl.hostname);
      const allowedProductionOrigin =
        aiServiceUrl.protocol === 'http:' &&
        allowedProductionHost &&
        aiServiceUrl.port === '8100' &&
        !hasForbiddenUrlParts;

      if (hasForbiddenUrlParts || !(values.NODE_ENV === 'production' ? allowedProductionOrigin : allowedDevelopmentOrigin)) {
        throw new Error('AI service URL is outside the approved private service boundary');
      }
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['AI_SERVICE_URL'],
        message: values.NODE_ENV === 'production'
          ? 'must use an approved private AI service origin on port 8100'
          : 'must be a loopback HTTP(S) origin without credentials, path, query or fragment',
      });
    }

    if (values.NODE_ENV === 'production') {
      try {
        const runtimeDatabaseUrl = new URL(values.DATABASE_URL);
        const runtimeDatabaseHost = runtimeDatabaseUrl.hostname.toLowerCase();
        if (!runtimeDatabaseHost.endsWith('.neon.tech') || !runtimeDatabaseHost.includes('-pooler.')) {
          throw new Error('Runtime database URL is not a pooled Neon endpoint');
        }
      } catch {
        context.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'must use the pooled Neon endpoint (hostname contains -pooler) for production runtime traffic',
        });
      }

      if (!values.AI_INTERNAL_SERVICE_TOKEN) {
        context.addIssue({
          code: 'custom',
          path: ['AI_INTERNAL_SERVICE_TOKEN'],
          message: 'is required in production for authenticated private service calls',
        });
      }

      if (values.MAIL_SMTP_HOST !== 'smtp.gmail.com' || values.MAIL_SMTP_PORT !== 587) {
        context.addIssue({
          code: 'custom',
          path: ['MAIL_SMTP_HOST'],
          message: 'production SMTP must use smtp.gmail.com on port 587 with STARTTLS',
        });
      }

      const oauthFields = [
        values.MAIL_SMTP_OAUTH_CLIENT_ID,
        values.MAIL_SMTP_OAUTH_CLIENT_SECRET,
        values.MAIL_SMTP_OAUTH_REFRESH_TOKEN,
      ];
      if (!values.MAIL_SMTP_ENABLED) {
        if (values.MAIL_SMTP_AUTH_METHOD !== 'none' || values.MAIL_SMTP_USER || values.MAIL_SMTP_PASSWORD || oauthFields.some(Boolean)) {
          context.addIssue({
            code: 'custom',
            path: ['MAIL_SMTP_ENABLED'],
            message: 'must remain false until the Gmail provider gate passes; do not configure credentials while disabled',
          });
        }
      } else {
        if (values.MAIL_SMTP_AUTH_METHOD === 'none' || !values.MAIL_SMTP_USER) {
          context.addIssue({
            code: 'custom',
            path: ['MAIL_SMTP_AUTH_METHOD'],
            message: 'enabled production SMTP requires an authenticated Gmail account',
          });
        }
        if (values.MAIL_SMTP_USER && values.MAIL_FROM.toLowerCase() !== values.MAIL_SMTP_USER.toLowerCase()) {
          context.addIssue({
            code: 'custom',
            path: ['MAIL_FROM'],
            message: 'must match the authenticated Gmail sender address',
          });
        }
        if (values.MAIL_SMTP_AUTH_METHOD === 'app_password') {
          if (!values.MAIL_SMTP_PASSWORD || oauthFields.some(Boolean)) {
            context.addIssue({
              code: 'custom',
              path: ['MAIL_SMTP_PASSWORD'],
              message: 'App Password mode requires only MAIL_SMTP_PASSWORD; use it only when the Gmail account is eligible',
            });
          }
        } else if (values.MAIL_SMTP_AUTH_METHOD === 'oauth2') {
          if (oauthFields.some((value) => !value) || values.MAIL_SMTP_PASSWORD) {
            context.addIssue({
              code: 'custom',
              path: ['MAIL_SMTP_OAUTH_CLIENT_ID'],
              message: 'OAuth2 mode requires client ID, client secret and refresh token, and forbids MAIL_SMTP_PASSWORD',
            });
          }
        }
      }
    } else {
      const localSmtpHost = ['127.0.0.1', 'localhost', '::1'].includes(values.MAIL_SMTP_HOST);
      if (!localSmtpHost) {
        context.addIssue({
          code: 'custom',
          path: ['MAIL_SMTP_HOST'],
          message: 'development/test SMTP must use a loopback Mailpit host',
        });
      }

      // compose.phase4-test.yaml maps the container's Mailpit port 1025 to
      // host port 1026. Keep 1025 as the default, but allow that explicit
      // local-only test mapping without permitting a non-loopback SMTP host.
      if (![1025, 1026].includes(values.MAIL_SMTP_PORT)) {
        context.addIssue({
          code: 'custom',
          path: ['MAIL_SMTP_PORT'],
          message: 'development/test Mailpit port must be 1025 (default) or 1026 (Phase 4 test mapping)',
        });
      }

      if (
        values.MAIL_SMTP_AUTH_METHOD !== 'none' || values.MAIL_SMTP_USER || values.MAIL_SMTP_PASSWORD ||
        values.MAIL_SMTP_OAUTH_CLIENT_ID || values.MAIL_SMTP_OAUTH_CLIENT_SECRET ||
        values.MAIL_SMTP_OAUTH_REFRESH_TOKEN
      ) {
        context.addIssue({
          code: 'custom',
          path: ['MAIL_SMTP_AUTH_METHOD'],
          message: 'development/test Mailpit must not use SMTP credentials or authentication',
        });
      }
    }

    for (const origin of values.CORS_ORIGINS) {
      try {
        const parsedOrigin = new URL(origin);
        if (
          (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') ||
          parsedOrigin.origin !== origin ||
          (values.NODE_ENV === 'production' && parsedOrigin.protocol !== 'https:')
        ) {
          throw new Error('Origin must be an exact HTTP(S) origin');
        }
      } catch {
        context.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'contains an invalid HTTP(S) origin',
        });
      }
    }

    const adminFields = [values.ADMIN_BOOTSTRAP_NAME, values.ADMIN_BOOTSTRAP_EMAIL, values.ADMIN_BOOTSTRAP_PASSWORD];
    const providedAdminFields = adminFields.filter((value) => value !== undefined).length;
    if (providedAdminFields !== 0 && providedAdminFields !== adminFields.length) {
      context.addIssue({
        code: 'custom',
        path: ['ADMIN_BOOTSTRAP_EMAIL'],
        message: 'ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD must be supplied together',
      });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv): AppConfig {
  const production = source.NODE_ENV === 'production';
  const normalizedSource: NodeJS.ProcessEnv = {
    ...source,
    AI_SERVICE_URL: source.AI_SERVICE_URL ?? (production ? 'http://ai-service:8100' : 'http://127.0.0.1:8100'),
    MAIL_SMTP_ENABLED: source.MAIL_SMTP_ENABLED ?? (production ? 'false' : 'true'),
    MAIL_SMTP_HOST: source.MAIL_SMTP_HOST ?? (production ? 'smtp.gmail.com' : '127.0.0.1'),
    MAIL_SMTP_PORT: source.MAIL_SMTP_PORT ?? (production ? '587' : '1025'),
  };
  const result = envSchema.safeParse(normalizedSource);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join('.') : 'environment';
      return `${field}: ${issue.message}`;
    });

    throw new Error(`Invalid backend configuration:\n${problems.join('\n')}`);
  }

  return result.data;
}

export const env = loadEnv(process.env);
