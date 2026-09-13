import type { DomainErrorAnswer } from './domain-error-resolver.js';
import type { UpstreamErrorAnswer } from './upstream-error.js';

/** A constructor of an `Error` subclass - the key of a type-keyed error map, never called through. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- no parameter list is a supertype of all constructors
export type ErrorClass<E extends Error = Error> = new (...args: any[]) => E;

/** A transport's map from an error's CONSTRUCTOR IDENTITY to the answer this wire renders for it. */
export type DomainErrorMap = ReadonlyMap<ErrorClass, DomainErrorAnswer>;

/**
 * A transport's map from the `code` a fronted service rendered to this transport's own answer.
 *
 * A plain object rather than a `Map`: the key is a string the source spells literally, so an object literal already
 * carries the lookup and the literal keys a builder would otherwise have to hand back.
 */
export type UpstreamErrorMap = Readonly<Record<string, UpstreamErrorAnswer>>;
