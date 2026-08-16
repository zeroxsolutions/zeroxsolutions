import type { ErrorClass, ErrorMap } from '../../shared/error-map.js';
import type { ResolvedError } from './error-handler.js';


/** The wire metadata a transport maps a domain-error class to. */
export interface ErrorMeta {
  /** The HTTP status the transport emits for this error type. */
  status: number;
  /** The human-readable JSON:API error `title`. */
  title: string;
  /** The machine-readable `code`; omit to render no `code` member on the wire. */
  code?: string;
}

/**
 * Builds a transport's type-keyed error map — each entry pairs a concrete `Error` subclass with the
 * wire metadata the transport renders it as. The domain raises the plain error; this transport-owned
 * map is the single place that decides its status/title/code, so a change of wire format touches only
 * this table, never the domain.
 *
 * @param entries - `[ErrorClass, { status, title, code? }]` pairs; each key must be an `Error` subclass
 * @returns a `Map` keyed on the error class, consumed by {@link createDomainErrorResolver}
 */
export function defineErrorMap(entries: Iterable<readonly [ErrorClass, ErrorMeta]>): ErrorMap<ErrorMeta> {
  return new Map(entries);
}

/**
 * Builds a `resolve` hook for `createErrorHandler` that maps a raised error to its wire document
 * **by the error's type** (its constructor identity), from a transport-owned registry. A registry hit
 * renders the mapped `{ status, title, code? }` with the error's `message` as `detail`; a miss returns
 * `undefined`, so the error falls through to the shared handler and is rendered as a generic 500.
 * Registry membership is thus the sole discriminator between a known domain failure and an unexpected
 * bug: a domain error missing from the map surfaces loudly as a 500, not a lenient default.
 *
 * @param registry - the type-keyed map from {@link defineErrorMap}
 * @returns a resolver `(err) => ResolvedError | undefined` to pass as `createErrorHandler`'s `resolve`
 */
export function createDomainErrorResolver(
  registry: ErrorMap<ErrorMeta>,
): (err: Error) => ResolvedError | undefined {
  return (err) => {
    const meta = registry.get(err.constructor as ErrorClass);
    if (!meta) {
      return undefined;
    }
    return {
      status: meta.status,
      errors: [
        {
          status: String(meta.status),
          ...(meta.code !== undefined ? { code: meta.code } : {}),
          title: meta.title,
          detail: err.message,
        },
      ],
    };
  };
}
