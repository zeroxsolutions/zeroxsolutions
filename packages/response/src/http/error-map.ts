import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorClass, ErrorMap } from '../lib/shared/error-map.js';

/** The wire answer a transport gives one error type; the error's own `message` supplies the rest. */
export interface ErrorMeta {
  status: ContentfulStatusCode;
  code: string;
}

/** Builds a transport's type-keyed error map - the one place deciding how each error type answers on the wire. */
export function defineErrorMap(entries: Iterable<readonly [ErrorClass, ErrorMeta]>): ErrorMap<ErrorMeta> {
  return new Map(entries);
}
