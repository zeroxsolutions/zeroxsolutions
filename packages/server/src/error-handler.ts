import { getLogger } from '@logtape/logtape';
import type { Context, ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  BASE_ERROR_CODES,
  JsonApiError,
  JSON_API_MEDIA_TYPE,
  toErrorDocument,
  toErrorObject,
  type ErrorObject,
  type ResolvedError,
} from '@zeroxsolutions/response';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

// The `code` and `title` each HTTP status is answered with, from the first entry the base registry gives it.
const META_BY_STATUS = new Map<number, { code: string; title: string }>();
for (const [name, meta] of Object.entries(BASE_ERROR_CODES)) {
  if (!META_BY_STATUS.has(meta.status)) {
    META_BY_STATUS.set(meta.status, { code: name.toLowerCase(), title: meta.title });
  }
}

// Projects a failure hono raised - or one nothing claimed - onto a JSON:API error object by HTTP status.
function errorObjectByStatus(err: Error, namespace: string): ErrorObject {
  const status = err instanceof HTTPException ? err.status : 500;
  const meta = META_BY_STATUS.get(status) ?? { code: 'error', title: 'Error' };
  const detail = err instanceof HTTPException ? err.message : 'Internal server error';
  return {
    status: String(status),
    code: `${namespace}.${meta.code}`,
    title: meta.title,
    ...(detail && detail !== meta.title ? { detail } : {}),
  };
}

/** Tunes {@link createErrorHandler} for a specific transport (the edge gateway vs a service). */
export interface ErrorHandlerOptions extends SurfaceVocabulary {
  /**
   * The ISOLATE's own logging category, which the unhandled-500 line is written under. Required
   * rather than defaulted: a category the isolate did not configure is silent, and silence here
   * looks the same as a request that never failed.
   */
  category: readonly string[];
  /** Resolves a transport's own error type first; `undefined` falls through to the built-in dispatch. */
  resolve?: (err: Error, c: Context) => ResolvedError | undefined;
  /** A request id stamped onto each error object's `id` when it carries none, so a client can correlate. */
  requestId?: (c: Context) => string | undefined | null;
}

/**
 * The one central `onError` a transport installs, rendering every failure as one `application/vnd.api+json`
 * `errors[]` document. It asks, in order: `resolve`, then a request the validation hook rejected, then a
 * {@link JsonApiError} as thrown, then the HTTP status alone.
 *
 * A failure none of those claimed is written to the log before it answers, because the generic 500 it renders
 * carries nothing of the error itself.
 */
export function createErrorHandler(options: ErrorHandlerOptions): ErrorHandler {
  const logger = getLogger(options.category);

  return (err, c) => {
    const requestId = options.requestId?.(c);
    const stamp = (e: ErrorObject): ErrorObject => (requestId && !e.id ? { ...e, id: requestId } : e);

    const claimed: ResolvedError | undefined =
      options.resolve?.(err, c) ??
      (err instanceof RequestInvalid ? { status: err.status, errors: err.errors } : undefined) ??
      (err instanceof JsonApiError ? { status: err.status, errors: [toErrorObject(err)] } : undefined);

    if (!claimed && !(err instanceof HTTPException)) {
      logger.error('http.error.unhandled {method} {path} {type}', {
        // Undefined where a transport never mounted `requestId()` - minting one here is a second id for one request.
        requestId: requestId ?? c.get('requestId'),
        method: c.req.method,
        // `path`, not `url`: a query string is where a caller puts a token, and a sink keeps what it is given.
        path: c.req.path,
        type: err.name,
        message: err.message,
      });
    }

    const resolved: ResolvedError = claimed ?? {
      status: err instanceof HTTPException ? err.status : 500,
      errors: [errorObjectByStatus(err, options.namespace)],
    };

    const doc = toErrorDocument(resolved.errors.map(stamp));
    return c.body(JSON.stringify(doc), resolved.status as ContentfulStatusCode, {
      'Content-Type': JSON_API_MEDIA_TYPE,
    });
  };
}
