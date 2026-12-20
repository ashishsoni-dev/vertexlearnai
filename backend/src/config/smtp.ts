import type { AppConfig } from './env.js';

type SmtpConfig = Pick<
  AppConfig,
  | 'NODE_ENV'
  | 'MAIL_SMTP_HOST'
  | 'MAIL_SMTP_PORT'
  | 'MAIL_SMTP_AUTH_METHOD'
  | 'MAIL_SMTP_USER'
  | 'MAIL_SMTP_PASSWORD'
  | 'MAIL_SMTP_OAUTH_CLIENT_ID'
  | 'MAIL_SMTP_OAUTH_CLIENT_SECRET'
  | 'MAIL_SMTP_OAUTH_REFRESH_TOKEN'
>;

export type SmtpTransportOptions = {
  host: string;
  port: number;
  secure: false;
  requireTLS: boolean;
  tls?: { minVersion: 'TLSv1.2'; rejectUnauthorized: true };
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  auth?:
    | { type: 'OAuth2'; user: string; clientId: string; clientSecret: string; refreshToken: string }
    | { user: string; pass: string };
};

/** Build SMTP settings only from validated environment configuration. */
export function buildSmtpTransportOptions(config: SmtpConfig): SmtpTransportOptions {
  const production = config.NODE_ENV === 'production';
  const options: SmtpTransportOptions = {
    host: config.MAIL_SMTP_HOST,
    port: config.MAIL_SMTP_PORT,
    secure: false,
    requireTLS: production,
    ...(production
      ? { tls: { minVersion: 'TLSv1.2' as const, rejectUnauthorized: true } }
      : {}),
    connectionTimeout: 3_000,
    greetingTimeout: 3_000,
    socketTimeout: 10_000,
  };

  if (!production || config.MAIL_SMTP_AUTH_METHOD === 'none') {
    return options;
  }

  if (config.MAIL_SMTP_AUTH_METHOD === 'oauth2') {
    return {
      ...options,
      auth: {
        type: 'OAuth2' as const,
        user: config.MAIL_SMTP_USER!,
        clientId: config.MAIL_SMTP_OAUTH_CLIENT_ID!,
        clientSecret: config.MAIL_SMTP_OAUTH_CLIENT_SECRET!,
        refreshToken: config.MAIL_SMTP_OAUTH_REFRESH_TOKEN!,
      },
    };
  }

  return {
    ...options,
    auth: {
      user: config.MAIL_SMTP_USER!,
      // Gmail App Passwords are displayed in groups; remove display whitespace.
      pass: config.MAIL_SMTP_PASSWORD!.replace(/\s+/g, ''),
    },
  };
}
