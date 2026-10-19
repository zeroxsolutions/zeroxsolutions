import { errorEntry, type DomainErrorAnswer, type DomainErrorEntry } from './domain-error-resolver.js';
import type { ErrorClass } from './error-map.js';
import type { ErrorDocument, ErrorLinks, ErrorSource } from './errors/error-document.js';
import type { ErrorStatus } from './errors/error-registry.js';
import { JsonApiError } from './errors/jsonapi-error.js';
import type { Meta } from './primitives.js';
import { createUpstreamErrorTranslator, type UpstreamErrorAnswer } from './upstream-error.js';

/** An answer thrown as it stands, its `code` one of the consumer's own. */
export interface ErrorAnswer<C extends string> extends ErrorStatus {
  code: C;
  /** Human-readable and request-specific; the error's `message` falls back to the title without one. */
  detail?: string;
  /** Where in the request the error originates. */
  source?: ErrorSource;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /** The data a client acts on that no other member carries. */
  meta?: Meta;
}

/** {@link UpstreamErrorAnswer}, its `code` one of the consumer's own. */
export type CodedUpstreamErrorAnswer<C extends string> = UpstreamErrorAnswer & { code: C };

/** {@link DomainErrorAnswer}, its `code` one of the consumer's own. */
export type CodedDomainErrorAnswer<C extends string, E extends Error> = DomainErrorAnswer<E> & { code: C };

/**
 * Every key of `A` that `Shape` does not declare, typed `never`. An argument inferred into a type parameter gets no
 * excess-property check, so without this a misspelled optional key, `detial` for `detail`, would compile and the
 * answer would reach a client without it.
 */
type Exact<A, Shape> = A & { [K in Exclude<keyof A, keyof Shape>]: never };

/** What {@link createJsonApiErrors} hands back, every answer held to the codes it was given. */
export interface JsonApiErrors<C extends string> {
  /** The error to throw for one answer, which `onError` renders. */
  error<A extends ErrorAnswer<C>>(answer: Exact<A, ErrorAnswer<C>>): JsonApiError;
  /**
   * {@link createUpstreamErrorTranslator}, its answers keyed by the codes the fronted service publishes: a key it never
   * renders would never match, and its document would answer the fallback without anything saying so.
   */
  translator<const U extends string>(
    upstreamCodes: readonly U[],
    answers: { readonly [K in U]?: CodedUpstreamErrorAnswer<C> },
    fallback: Omit<ErrorAnswer<C>, 'meta' | 'source'>,
  ): (document: ErrorDocument) => JsonApiError;
  /** {@link errorEntry}, its answer's code held to the consumer's list. */
  entry<E extends Error>(type: ErrorClass<E>, answer: CodedDomainErrorAnswer<C, E>): DomainErrorEntry;
}

/**
 * Binds the error codes a transport publishes, so every answer it throws, translates or maps spells one of them or
 * fails to compile.
 *
 * The list is a value rather than a type argument, and so is each fronted service's in `translator`: with nothing
 * passed there is no list to fall back on, where a type parameter left out would widen to `string`. Neither list is
 * read at runtime; the compiler has already held every answer to it.
 */
export const createJsonApiErrors: <const C extends string>(codes: readonly C[]) => JsonApiErrors<C> = () => ({
  error: (answer) => new JsonApiError(answer),
  translator: (_upstreamCodes, answers, fallback) =>
    createUpstreamErrorTranslator(answers as Readonly<Record<string, UpstreamErrorAnswer>>, fallback),
  entry: (type, answer) => errorEntry(type, answer),
});
