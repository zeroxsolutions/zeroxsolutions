import type { Context, ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { buildErrorDocument, toErrorObject } from '../errors/build-error-document.js';
import type { ErrorObject } from '../errors/error-document.js';
import { BASE_ERROR_CODES } from '../errors/error-registry.js';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { JSON_API_MEDIA_TYPE } from '../negotiation/media-type.js';

// status → { code, title }, derived once from the shared base registry (first code per status wins).
const META_BY_STATUS = new Map<number, { code: string; title: string }>();
for (const [name, meta] of Object.entries(BASE_ERROR_CODES)) {
  if (!META_BY_STATUS.has(meta.status)) {
    META_BY_STATUS.set(meta.status, { code: name.toLowerCase(), title: meta.title });
  }
}

// Projects a bare `HTTPException` (or an unhandled error) onto a JSON:API error object by HTTP status.
function httpExceptionToErrorObject(err: Error): ErrorObject {
  const status = err instanceof HTTPException ? err.status : 500;
  const meta = META_BY_STATUS.get(status) ?? { code: 'error', title: 'Error' };
  const detail = err instanceof HTTPException ? err.message : 'Internal server error';
  return {
    status: String(status),
    code: meta.code,
    title: meta.title,
    ...(detail && detail !== meta.title ? { detail } : {}),
  };
}

/** A resolved failure: the HTTP status to emit and the JSON:API error objects to render. */
export interface ResolvedError {
  status: number;
  errors: ErrorObject[];
}

/** Tunes {@link createJsonApiErrorHandler} for a specific transport (the edge gateway vs a service). */
export interface JsonApiErrorHandlerOptions {
  /**
   * Resolves a transport-specific error type before the built-in dispatch; returning `undefined` falls
   * through to the `JsonApiError` / `HTTPException` mapping. The edge gateway uses it to forward a
   * fronted service's error objects verbatim (an upstream error carrier).
   */
  resolve?: (err: Error, c: Context) => ResolvedError | undefined;
  /**
   * Extracts a request id to stamp onto each error object's `id` when it carries none, so a client can
   * correlate the failure (the edge gateway supplies Cloudflare's `cf-ray`).
   */
  requestId?: (c: Context) => string | undefined | null;
}

/**
 * Builds a Hono `onError` handler that renders every failure as one JSON:API `errors[]` document
 * (`application/vnd.api+json`) at a consistent status, so every route fails the same shape (the
 * `error-central-onerror-not-per-handler` discipline). A thrown {@link JsonApiError} renders its own
 * members verbatim; a bare `HTTPException` (or an unhandled error) is mapped by status via the shared
 * base registry. A transport MAY intercept its own error types via `options.resolve` and stamp a
 * request id via `options.requestId`.
 *
 * @param options - per-transport hooks; omit for a plain service that only throws {@link JsonApiError}
 */
export function createJsonApiErrorHandler(options: JsonApiErrorHandlerOptions = {}): ErrorHandler {
  return (err, c) => {
    const requestId = options.requestId?.(c);
    const stamp = (e: ErrorObject): ErrorObject => (requestId && !e.id ? { ...e, id: requestId } : e);

    const resolved: ResolvedError =
      options.resolve?.(err, c) ??
      (err instanceof JsonApiError
        ? { status: err.status, errors: [toErrorObject(err)] }
        : {
            status: err instanceof HTTPException ? err.status : 500,
            errors: [httpExceptionToErrorObject(err)],
          });

    const doc = buildErrorDocument(resolved.errors.map(stamp));
    return c.body(JSON.stringify(doc), resolved.status as ContentfulStatusCode, {
      'Content-Type': JSON_API_MEDIA_TYPE,
    });
  };
}
