export interface MigrationDatabaseUrlOptions {
  readonly nodeEnv: string;
  readonly runtimeDatabaseUrl: string | undefined;
  readonly migrationDatabaseUrl: string | undefined;
}

/**
 * Resolve the connection used by Drizzle Kit.
 *
 * Production migrations must receive a separate direct Neon URL. The API's
 * DATABASE_URL remains pooled and is never reused as a production migration
 * fallback. Local development/test keeps the existing DATABASE_URL fallback.
 */
export function resolveMigrationDatabaseUrl(options: MigrationDatabaseUrlOptions): string {
  const explicitMigrationUrl = options.migrationDatabaseUrl?.trim();
  const selectedUrl = explicitMigrationUrl || (
    options.nodeEnv === 'production' ? undefined : options.runtimeDatabaseUrl?.trim()
  );

  if (!selectedUrl) {
    throw new Error(
      'DATABASE_MIGRATION_URL is required for production Drizzle commands; use the direct Neon endpoint without -pooler.',
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(selectedUrl);
  } catch {
    throw new Error('Drizzle database URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
    throw new Error('Drizzle database URL must use the PostgreSQL protocol and include a hostname.');
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (hostname.endsWith('.neon.tech') && hostname.includes('-pooler.')) {
    throw new Error('DATABASE_MIGRATION_URL must use a direct Neon endpoint; pooled -pooler URLs are not accepted.');
  }

  if (options.nodeEnv === 'production' && !hostname.endsWith('.neon.tech')) {
    throw new Error('Production DATABASE_MIGRATION_URL must use the direct Neon endpoint.');
  }

  return selectedUrl;
}
