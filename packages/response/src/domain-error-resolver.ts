import type { DomainErrorMap, ErrorClass } from './error-map.js';
import type { ErrorLinks, ErrorSource } from './errors/error-document.js';
import type { ErrorStatus } from './errors/error-registry.js';
import type { ResolvedError } from './errors/resolved-error.js';
import type { Meta } from './primitives.js';

/** What a transport renders for one domain-error class. */
export interface DomainErrorAnswer<E extends Error = Error> extends ErrorStatus {
  /** This transport's own word for the failure, which a client switches on. */
  code: string;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /**
   * The request slot to blame, read off the raised error - omit to render no `source` member.
   *
   * It lives in the MAP and not on the error because the two name different things: an error knows it refused a query
   * parameter, and which member of the standard's `source` carries that is what this transport decides.
   */
  source?: (error: E) => ErrorSource;
  /** The data a client acts on, read off the raised error - omit to render no `meta` member. */
  meta?: (error: E) => Meta;
  /** The fields of the handler's log line for this error, read off the raised error - never sent to the client. */
  logged?: (error: E) => Record<string, unknown>;
}

/** One entry of a domain error map: the class it answers for, and that answer. */
export interface DomainErrorEntry {
  readonly type: ErrorClass;
  readonly answer: DomainErrorAnswer;
}

/** One entry of that map, inferring the error type so its `source`, `meta` and `logged` read the members that class has. */
export function errorEntry<E extends Error>(type: ErrorClass<E>, answer: DomainErrorAnswer<E>): DomainErrorEntry {
  // The map is keyed by constructor identity and only ever read back through that key, so the answer declared here is
  // only ever handed an instance of `type`.
  return { type, answer: answer as DomainErrorAnswer };
}

/** Builds a transport's type-keyed error map - the one place deciding how each error type answers on the wire. */
export function defineErrorMap(entries: Iterable<DomainErrorEntry>): DomainErrorMap {
  return new Map(Array.from(entries, ({ type, answer }) => [type, answer] as const));
}

/**
 * A `createErrorHandler` `resolve` hook mapping a raised error by its constructor identity - a hit renders the entry's
 * answer with the error's `message` as `detail`, a miss returns `undefined` so an unregistered type falls through to a
 * generic 500.
 */
export function createDomainErrorResolver(map: DomainErrorMap): (error: Error) => ResolvedError | undefined {
  return (error) => {
    const answer = map.get(error.constructor as ErrorClass);
    if (!answer) {
      return undefined;
    }
    const source = answer.source?.(error);
    const meta = answer.meta?.(error);
    const logged = answer.logged?.(error);
    return {
      status: answer.status,
      errors: [
        {
          ...(answer.links !== undefined ? { links: answer.links } : {}),
          status: String(answer.status),
          code: answer.code,
          title: answer.title,
          detail: error.message,
          ...(source !== undefined ? { source } : {}),
          ...(meta !== undefined ? { meta } : {}),
        },
      ],
      ...(logged !== undefined ? { logged } : {}),
    };
  };
}
