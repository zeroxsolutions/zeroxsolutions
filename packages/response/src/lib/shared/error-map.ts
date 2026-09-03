/** A constructor of an `Error` subclass - the key of a type-keyed error map, never called through. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- no parameter list is a supertype of all constructors
export type ErrorClass<E extends Error = Error> = new (...args: any[]) => E;

/**
 * A transport's type-keyed error map, generic in the metadata because that half is wire-specific while
 * the keying by constructor identity is not; each wire subpath pins its own meta.
 */
export type ErrorMap<TMeta> = ReadonlyMap<ErrorClass, TMeta>;
