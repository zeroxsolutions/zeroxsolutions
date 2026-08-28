import type { ErrorClass, ErrorMap } from '../../shared/error-map.js';
import type { ResolvedError } from './error-handler.js';


/** The wire metadata a transport maps a domain-error class to. */
export interface ErrorMeta {
  /** The HTTP status this error type answers with. */
  status: number;
  title: string;
  /** The machine-readable `code`; omit to render no `code` member on the wire. */
  code?: string;
}

/** Builds a transport's type-keyed error map - the one place deciding how each error type answers on the wire. */
export function defineErrorMap(entries: Iterable<readonly [ErrorClass, ErrorMeta]>): ErrorMap<ErrorMeta> {
  return new Map(entries);
}

/**
 * A `createErrorHandler` `resolve` hook mapping a raised error by its constructor identity - a hit renders
 * the registered `{ status, title, code? }` with the error's `message` as `detail`, a miss returns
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
