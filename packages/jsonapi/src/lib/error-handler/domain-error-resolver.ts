import type { ResolvedError } from './create-error-handler.js';

/**
 * A constructor of an `Error` subclass — the key of a type-keyed error map. The `any[]` args are the
 * standard upper bound for "any constructor": a fixed parameter list cannot be a supertype of a
 * constructor that takes required arguments, so `any` is required here. The map only ever *reads* keys
 * by identity (`registry.get(err.constructor)`) and never constructs a value through this type.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- upper-bound constructor type; keys are read by identity, never invoked
export type DomainErrorClass = new (...args: any[]) => Error;

/** The wire metadata a transport maps a domain-error class to. */
export interface DomainErrorMeta {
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
export function defineErrorMap(
  entries: Iterable<readonly [DomainErrorClass, DomainErrorMeta]>,
): Map<DomainErrorClass, DomainErrorMeta> {
  return new Map(entries);
}

/**
 * Builds a `resolve` hook for `createJsonApiErrorHandler` that maps a raised error to its wire document
 * **by the error's type** (its constructor identity), from a transport-owned registry. A registry hit
 * renders the mapped `{ status, title, code? }` with the error's `message` as `detail`; a miss returns
 * `undefined`, so the error falls through to the shared handler and is rendered as a generic 500.
 * Registry membership is thus the sole discriminator between a known domain failure and an unexpected
 * bug: a domain error missing from the map surfaces loudly as a 500, not a lenient default.
 *
 * @param registry - the type-keyed map from {@link defineErrorMap}
 * @returns a resolver `(err) => ResolvedError | undefined` to pass as `createJsonApiErrorHandler`'s `resolve`
 */
export function createDomainErrorResolver(
  registry: ReadonlyMap<DomainErrorClass, DomainErrorMeta>,
): (err: Error) => ResolvedError | undefined {
  return (err) => {
    const meta = registry.get(err.constructor as DomainErrorClass);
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
