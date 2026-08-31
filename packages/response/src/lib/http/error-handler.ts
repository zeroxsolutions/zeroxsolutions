import { getLogger } from '@logtape/logtape';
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

/** The category the unhandled-500 line is written under - a consumer's `configureSync` decides its sink. */
const logger = getLogger(['response', 'http']);

/** The one central `onError` a transport installs; an unmapped error type answers 500 carrying nothing of itself. */
export function createErrorHandler(errors: ErrorMap<ErrorMeta> = new Map()): ErrorHandler {
  return (err, c) => {
    if (err instanceof HttpError) return c.json(err.body, err.status);

    const meta = errors.get(err.constructor as ErrorClass);
    if (meta) return c.json({ code: meta.code, message: err.message }, meta.status);

    if (err instanceof HTTPException) {
      return c.json({ code: codeForStatus(err.status), message: err.message }, err.status);
    }

    logger.error('http.error.unhandled {method} {path} {type}', {
      // hono's requestId() sets this variable, so the line lands under the id the caller was answered with;
      // a transport that never mounts it leaves the field undefined rather than minting a second id.
      requestId: c.get('requestId'),
      method: c.req.method,
      // `path`, not `url`: a query string is where a caller puts a token, and a sink keeps what it is given.
      path: c.req.path,
      type: err.name,
      message: err.message,
    });
    return c.json(UNEXPECTED, 500);
  };
}
