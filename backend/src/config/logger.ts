import winston, { format } from 'winston';
import { env } from './env.js';
import { redactSensitiveData } from '../utils/redact.js';

const redactFormat = format((info) => {
  const safeInfo = redactSensitiveData(info);
  if (safeInfo !== null && typeof safeInfo === 'object' && !Array.isArray(safeInfo)) {
    for (const key of Object.keys(info)) {
      delete info[key];
    }
    Object.assign(info, safeInfo);
  }
  return info;
});

/** Shared structured logger. Request bodies, cookies and authorization headers are never logged. */
export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  defaultMeta: { service: 'vertexlearn-ai-api' },
  format: format.combine(format.errors({ stack: true }), format.timestamp(), redactFormat(), format.json()),
  transports: [new winston.transports.Console()],
});
