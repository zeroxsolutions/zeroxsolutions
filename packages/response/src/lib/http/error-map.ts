import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorClass, ErrorMap } from '../shared/error-map.js';

/** The wire answer a transport gives one error type; the error's own `message` supplies the rest. */
export interface ErrorMeta {
  status: ContentfulStatusCode;
  code: string;
}

/**
 * Builds a transport's type-keyed error map for the plain body. The domain raises a plain `Error`;
 * this table is the one place that decides how each type answers on the wire, so `lib/` never learns
 * HTTP.
 */
export function defineErrorMap(entries: Iterable<readonly [ErrorClass, ErrorMeta]>): ErrorMap<ErrorMeta> {
  return new Map(entries);
}
