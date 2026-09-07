import type { ErrorClass, ErrorMap } from '../lib/shared/error-map.js';
import type { ErrorSource } from './errors/error-document.js';
import type { ResolvedError } from './errors/resolved-error.js';

/** The wire metadata a transport maps a domain-error class to. */
export interface ErrorMeta<E extends Error = Error> {
  /** The HTTP status this error type answers with. */
  status: number;
  title: string;
  /** The machine-readable `code`; omit to render no `code` member on the wire. */
  code?: string;
  /**
   * The request slot to blame, read off the raised error - omit to render no `source` member.
   *
   * It lives in the MAP and not on the error because the two name different things: an error knows it refused a query
   * parameter, and which member of the standard's `source` carries that is what this transport decides.
   */
  source?: (error: E) => ErrorSource;
}

/** Builds a transport's type-keyed error map - the one place deciding how each error type answers on the wire. */
export function defineErrorMap(entries: Iterable<readonly [ErrorClass, ErrorMeta]>): ErrorMap<ErrorMeta> {
  return new Map(entries);
}

/** One entry of that map, inferring the error type so its `source` reads the members that class actually has. */
export function errorEntry<E extends Error>(
  type: ErrorClass<E>,
  meta: ErrorMeta<E>,
): readonly [ErrorClass, ErrorMeta] {
  // The map is keyed by constructor identity and only ever read back through that key, so the pair declared here is
  // the pair the resolver hands the error to.
  return [type, meta as ErrorMeta];
}

/**
 * A `createErrorHandler` `resolve` hook mapping a raised error by its constructor identity - a hit renders
 * the registered `{ status, title, code?, source? }` with the error's `message` as `detail`, a miss returns
 * `undefined` so an unregistered type falls through to a generic 500.
 */
export function createDomainErrorResolver(
  registry: ErrorMap<ErrorMeta>,
): (err: Error) => ResolvedError | undefined {
  return (err) => {
    const meta = registry.get(err.constructor as ErrorClass);
    if (!meta) {
      return undefined;
    }
    const source = meta.source?.(err);
    return {
      status: meta.status,
      errors: [
        {
          status: String(meta.status),
          ...(meta.code !== undefined ? { code: meta.code } : {}),
          title: meta.title,
          detail: err.message,
          ...(source !== undefined ? { source } : {}),
        },
      ],
    };
  };
}
