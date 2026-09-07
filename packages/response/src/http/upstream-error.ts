import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { UpstreamErrorMap } from '../lib/shared/upstream-error-map.js';
import type { ApiError } from './api-error.js';
import { HttpError } from './http-error.js';

/** This transport's answer to one `code` a fronted service renders - its own message, since the service's was written for its single internal caller. */
export interface UpstreamErrorMeta {
  status: ContentfulStatusCode;
  code: string;
  message: string;
}

/** Builds a transport's code-keyed upstream map - the one place deciding how a fronted service's failure answers here. */
export function defineUpstreamErrorMap(
  entries: Iterable<readonly [string, UpstreamErrorMeta]>,
): UpstreamErrorMap<UpstreamErrorMeta> {
  return new Map(entries);
}

/**
 * Translates a fronted service's rendered error into this transport's own, to be thrown so `onError` renders it.
 *
 * Neither the service's `code` nor its `message` survives the hop: the `code` names a namespace this surface's
 * contract never declared, and the message was written for a caller that is not this client. `fields` goes with
 * them - its paths name the SERVICE's request shape rather than the one the caller sent.
 */
export function toUpstreamError(
  errors: UpstreamErrorMap<UpstreamErrorMeta>,
  upstream: ApiError,
  fallback: UpstreamErrorMeta,
): HttpError {
  const mapped = errors.get(upstream.code) ?? fallback;
  return new HttpError(mapped.status, { code: mapped.code, message: mapped.message });
}
