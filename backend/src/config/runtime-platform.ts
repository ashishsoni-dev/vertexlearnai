export function isRailwayRuntime(source: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(source.RAILWAY_ENVIRONMENT_ID?.trim() && source.RAILWAY_SERVICE_ID?.trim());
}
