import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ApiError } from './api-error.js';
import type { ErrorClass, ErrorMap } from '../shared/error-map.js';
import type { ErrorMeta } from './error-map.js';
import { HttpError } from './http-error.js';
import { codeForStatus } from './status-code.js';

const UNEXPECTED: ApiError = {
  code: 'internal_server_error',
  message: 'Internal Server Error',
};

/**
 * Builds the one central `onError` a transport installs, so every route fails in the same shape.
 *
 * Map membership is the sole discriminator between a known domain failure and a bug: an error type the
 * map does not name answers 500 with nothing of its own on the wire, so forgetting an entry is loud
 * rather than a lenient 4xx.
 */
export function createErrorHandler(errors: ErrorMap<ErrorMeta> = new Map()): ErrorHandler {
  return (err, c) => {
    if (err instanceof HttpError) return c.json(err.body, err.status);

    const meta = errors.get(err.constructor as ErrorClass);
    if (meta) return c.json({ code: meta.code, message: err.message }, meta.status);

    if (err instanceof HTTPException) {
      return c.json({ code: codeForStatus(err.status), message: err.message }, err.status);
    }

    console.error(JSON.stringify({ event: 'error.unhandled', name: err.name, message: err.message }));
    return c.json(UNEXPECTED, 500);
  };
}
