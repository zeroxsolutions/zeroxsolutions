import { getLogger } from '@logtape/logtape';
import type { Context, ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { QueryNotPermitted } from '@zeroxsolutions/query';
import {
  BASE_ERROR_CODES,
  JsonApiError,
  JSON_API_MEDIA_TYPE,
  RequestConflict,
  RequestForbidden,
  toErrorDocument,
  toErrorObject,
  type ErrorObject,
  type ResolvedError,
} from '@zeroxsolutions/response';
import { exceptionOf } from '@zeroxsolutions/telemetry';
import { PermissionRefused } from '../permission-refused.js';
import { RequestInvalid } from './request-invalid.js';
import type { SurfaceVocabulary } from '../surface-vocabulary.js';
import { Unauthenticated } from '../unauthenticated.js';

// The `code` and `title` each HTTP status is answered with, from the first entry the base registry gives it.
const META_BY_STATUS = new Map<number, { code: string; title: string }>();
for (const [name, meta] of Object.entries(BASE_ERROR_CODES)) {
  if (!META_BY_STATUS.has(meta.status)) {
    META_BY_STATUS.set(meta.status, { code: name.toLowerCase(), title: meta.title });
  }
}

// The message template both levels write, so one search finds every error this handler answered.
const ANSWERED_LINE = 'http.error.answered {method} {path} {status} {claimedBy}';

/** The step of the handler's dispatch that answered a failure. */
type ClaimingStep = 'query' | 'request' | 'resolve' | 'auth' | 'validation' | 'jsonapi' | 'status';

/** A failure's answer, the step that claimed it, and what only the log is told. */
interface ClaimedError {
  claimedBy: ClaimingStep;
  resolved: ResolvedError;
  /** What the claiming step knows and the answer withholds, such as the permissions a guard refused. */
  logged?: Record<string, unknown>;
  /** Headers the render adds beside `Content-Type`, such as `WWW-Authenticate` or a kept `Retry-After`. */
  headers?: Record<string, string>;
}

// Projects a failure hono raised - or one nothing claimed - onto a JSON:API error object by HTTP status.
function errorObjectByStatus(err: Error, status: number, namespace: string): ErrorObject {
  const meta = META_BY_STATUS.get(status) ?? { code: 'error', title: 'Error' };
  const detail = err instanceof HTTPException ? err.message : undefined;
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
   * The ISOLATE's own logging category, which every answered failure's line is written under. Required
   * rather than defaulted: a category the isolate did not configure is silent, and silence here
   * looks the same as a request that never failed.
   */
  category: readonly string[];
  /** Resolves a transport's own error type first; `undefined` falls through to the built-in dispatch. */
  resolve?: (err: Error, c: Context) => ResolvedError | undefined;
  /** A request id stamped onto each error object's `id` when it carries none, so a client can correlate. */
  requestId?: (c: Context) => string | undefined | null;
  /**
   * The challenge every 401 names in `WWW-Authenticate`, for example `Bearer`. Required: RFC 9110 makes a 401 without
   * one a malformed answer, and a client then cannot tell which scheme to retry with.
   */
  authenticationChallenge: string;
}

// Asks each step of the dispatch in turn: a query the permit-list refused, a request document the route does not
// accept, `resolve`, a guard's refusal, a request the validation hook rejected, a `JsonApiError` as thrown, the HTTP
// status alone.
function claimError(err: Error, c: Context, options: ErrorHandlerOptions): ClaimedError {
  if (err instanceof QueryNotPermitted) {
    const error = {
      status: '400',
      code: `${options.namespace}.query_not_permitted`,
      title: BASE_ERROR_CODES.BAD_REQUEST.title,
      detail: err.message,
      source: { parameter: err.parameter },
    };
    return { claimedBy: 'query', resolved: { status: 400, errors: [error] } };
  }
  if (err instanceof RequestConflict || err instanceof RequestForbidden) {
    const conflict = err instanceof RequestConflict;
    const { status, title } = conflict ? BASE_ERROR_CODES.CONFLICT : BASE_ERROR_CODES.FORBIDDEN;
    const error = {
      status: String(status),
      code: `${options.namespace}.${conflict ? 'request_conflict' : 'request_forbidden'}`,
      title,
      detail: err.message,
      source: { pointer: err.pointer },
    };
    return { claimedBy: 'request', resolved: { status, errors: [error] } };
  }
  const resolved = options.resolve?.(err, c);
  if (resolved) {
    return { claimedBy: 'resolve', resolved, logged: resolved.logged };
  }
  if (err instanceof Unauthenticated) {
    const error = { status: '401', code: `${options.namespace}.unauthenticated`, title: 'Unauthenticated' };
    return { claimedBy: 'auth', resolved: { status: 401, errors: [error] } };
  }
  if (err instanceof PermissionRefused) {
    const error = { status: '403', code: `${options.namespace}.forbidden`, title: 'Forbidden' };
    return { claimedBy: 'auth', resolved: { status: 403, errors: [error] }, logged: { permissions: err.permissions } };
  }
  if (err instanceof RequestInvalid) {
    return { claimedBy: 'validation', resolved: { status: err.status, errors: err.errors } };
  }
  if (err instanceof JsonApiError) {
    return { claimedBy: 'jsonapi', resolved: { status: err.status, errors: [toErrorObject(err)] } };
  }
  const status = err instanceof HTTPException ? err.status : 500;
  // A thrown HTTPException can carry its own Response (e.g. a rate limiter's Retry-After); content-type and
  // content-length are this render's own to set, not the thrown response's.
  const kept =
    err instanceof HTTPException && err.res
      ? Object.fromEntries(
          [...err.res.headers].filter(([name]) => name !== 'content-type' && name !== 'content-length'),
        )
      : undefined;
  return {
    claimedBy: 'status',
    resolved: { status, errors: [errorObjectByStatus(err, status, options.namespace)] },
    headers: kept,
  };
}

// Names the challenge on a 401 whichever step claimed it, since a step answers its own status rather than the
// header RFC 9110 requires beside it. A kept HTTPException header already naming one is left alone: naming a
// second challenge would tell the client to retry with THIS scheme, which may not be the one the response chose.
function withChallenge(claimed: ClaimedError, authenticationChallenge: string): ClaimedError {
  if (claimed.resolved.status !== 401) return claimed;
  const named = Object.keys(claimed.headers ?? {}).some((name) => name.toLowerCase() === 'www-authenticate');
  if (named) return claimed;
  return { ...claimed, headers: { ...claimed.headers, 'WWW-Authenticate': authenticationChallenge } };
}

/**
 * The one central `onError` a transport installs, rendering every failure as one `application/vnd.api+json`
 * `errors[]` document. It asks, in order: a query the permit-list refused, then a request document the route does not
 * accept (`RequestConflict` as 409, `RequestForbidden` as 403, each naming its member in `source.pointer`), then
 * `resolve`, then a guard's own refusal, then a request the validation hook rejected, then a {@link JsonApiError} as
 * thrown, then the HTTP status alone.
 *
 * Every answer is written to the log before it goes out, at the level its status class decides: a 5xx at error,
 * because this side went wrong, anything else at warn, because the request was refused. Without the line, a
 * mapped 500 and a guard's 401 reach the client leaving no trace that the request arrived.
 *
 * Whichever step answers a 401, the response carries `WWW-Authenticate: {@link ErrorHandlerOptions.authenticationChallenge}`
 * - unless a kept `HTTPException` response already names one, which is left as the more specific answer.
 */
export function createErrorHandler(options: ErrorHandlerOptions): ErrorHandler {
  const logger = getLogger(options.category);

  return (err, c) => {
    const requestId = options.requestId?.(c);
    const stamp = (e: ErrorObject): ErrorObject => (requestId && !e.id ? { ...e, id: requestId } : e);

    const { claimedBy, resolved, logged, headers } = withChallenge(
      claimError(err, c, options),
      options.authenticationChallenge,
    );

    const line = {
      // First, so a step's own facts can never take the place of the ones every line carries.
      ...logged,
      // Undefined where a transport never mounted `requestId()` - minting one here is a second id for one request.
      requestId: requestId ?? c.get('requestId'),
      method: c.req.method,
      // `path`, not `url`: a query string is where a caller puts a token, and a sink keeps what it is given.
      path: c.req.path,
      status: resolved.status,
      claimedBy,
      ...exceptionOf(err),
    };
    if (resolved.status >= 500) {
      logger.error(ANSWERED_LINE, line);
    } else {
      logger.warn(ANSWERED_LINE, line);
    }

    const doc = toErrorDocument(resolved.errors.map(stamp));
    return c.body(JSON.stringify(doc), resolved.status as ContentfulStatusCode, {
      ...headers,
      'Content-Type': JSON_API_MEDIA_TYPE,
    });
  };
}
