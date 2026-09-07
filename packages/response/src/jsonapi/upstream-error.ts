import type { UpstreamErrorMap } from '../lib/shared/upstream-error-map.js';
import type { ErrorDocument } from './errors/error-document.js';
import type { ErrorCodeMeta } from './errors/error-registry.js';
import { JsonApiError } from './errors/jsonapi-error.js';

/** This transport's answer to one `code` a fronted service renders - its own title and detail, since the service's were written for its single internal caller. */
export interface UpstreamErrorMeta extends ErrorCodeMeta {
  code: string;
  /** Human-readable and request-specific; falls back to the title. */
  detail?: string;
}

/** Builds a transport's code-keyed upstream map - the one place deciding how a fronted service's failure answers here. */
export function defineUpstreamErrorMap(
  entries: Iterable<readonly [string, UpstreamErrorMeta]>,
): UpstreamErrorMap<UpstreamErrorMeta> {
  return new Map(entries);
}

/**
 * Translates a fronted service's rendered document into this transport's own error, to be thrown so `onError`
 * renders it - the document's FIRST error decides, because `createErrorHandler` renders exactly one per failure.
 *
 * Nothing of the service's document survives: its `code` names a namespace this surface's contract never
 * declared, and its `detail` was written for a caller that is not this client.
 */
export function toUpstreamError(
  errors: UpstreamErrorMap<UpstreamErrorMeta>,
  upstream: ErrorDocument,
  fallback: UpstreamErrorMeta,
): JsonApiError {
  const code = upstream.errors[0]?.code;
  const mapped = (code === undefined ? undefined : errors.get(code)) ?? fallback;
  return new JsonApiError({
    status: mapped.status,
    title: mapped.title,
    code: mapped.code,
    ...(mapped.detail === undefined ? {} : { detail: mapped.detail }),
  });
}
