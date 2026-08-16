/**
 * A constructor of an `Error` subclass - the key of a type-keyed error map. The `any[]` args are the
 * standard upper bound for "any constructor": a fixed parameter list cannot be a supertype of one that
 * takes required arguments. The map only ever reads keys by identity and never constructs through it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see above: the upper bound for any constructor
export type ErrorClass = new (...args: any[]) => Error;

/**
 * A transport's type-keyed error map. Generic in the metadata because that half IS wire-specific - a
 * plain body needs a `code`, an error object needs a `title` too - while the keying by constructor
 * identity is the same under either spelling. Each wire subpath pins its own meta and re-exports
 * `defineErrorMap` narrowed to it.
 */
export type ErrorMap<TMeta> = ReadonlyMap<ErrorClass, TMeta>;
