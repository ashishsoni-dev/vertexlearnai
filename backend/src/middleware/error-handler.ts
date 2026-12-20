import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/app-error.js';

type ParserError = Error & { type?: string };

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const requestId = String(response.locals.requestId ?? 'unknown');

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request contains invalid data.',
        details: error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
      requestId,
    });
    return;
  }

  if (error instanceof SyntaxError && (error as ParserError).type === 'entity.parse.failed') {
    response.status(400).json({
      error: { code: 'INVALID_JSON', message: 'The request body contains invalid JSON.' },
      requestId,
    });
    return;
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      error: { code: error.code, message: error.message },
      requestId,
    });
    return;
  }

  // Do not log the raw error message: database and infrastructure errors can contain secrets.
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  logger.error('Unhandled request error', { requestId, errorName });

  response.status(500).json({
    error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' },
    requestId,
  });
};
