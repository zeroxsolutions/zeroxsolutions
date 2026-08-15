import type { ContentfulStatusCode } from 'hono/utils/http-status';

/**
 * A constructor of an `Error` subclass - the key of a type-keyed error map. The `any[]` args are the
 * standard upper bound for "any constructor": a fixed parameter list cannot be a supertype of one that
 * takes required arguments. The map only ever reads keys by identity and never constructs through it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see above: the upper bound for any constructor
export type ErrorClass = new (...args: any[]) => Error;

/** The wire answer a transport gives one error type; the error's own `message` supplies the rest. */
export interface ErrorMeta {
  status: ContentfulStatusCode;
  code: string;
}

export type ErrorMap = ReadonlyMap<ErrorClass, ErrorMeta>;

/**
 * Builds a transport's type-keyed error map. The domain raises a plain `Error`; this table is the one
 * place that decides how each type answers on the wire, so `lib/` never learns HTTP.
 */
export function defineErrorMap(
  entries: Iterable<readonly [ErrorClass, ErrorMeta]>,
): ErrorMap {
  return new Map(entries);
}
