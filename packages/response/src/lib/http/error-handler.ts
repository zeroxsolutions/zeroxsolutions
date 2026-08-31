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

/** What the one central `onError` needs from the transport installing it. */
export interface ErrorHandlerOptions {
  /**
   * The ISOLATE's own logging category, which the unhandled-500 line is written under. Required
   * rather than defaulted: a category the isolate did not configure is silent, and silence here
   * looks the same as a request that never failed.
   */
  category: readonly string[];
  /** The error types this transport answers with a mapped status; an unmapped one answers 500 carrying nothing of itself. */
  errors?: ErrorMap<ErrorMeta>;
}

/** The one central `onError` a transport installs; an unmapped error type answers 500 carrying nothing of itself. */
export function createErrorHandler({ category, errors = new Map() }: ErrorHandlerOptions): ErrorHandler {
  const logger = getLogger(category);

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
