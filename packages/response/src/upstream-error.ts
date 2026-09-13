import type { UpstreamErrorMap } from './error-map.js';
import type { ErrorDocument, ErrorLinks } from './errors/error-document.js';
import type { ErrorStatus } from './errors/error-registry.js';
import { JsonApiError } from './errors/jsonapi-error.js';
import type { Meta } from './primitives.js';

/**
 * This transport's answer to one `code` a fronted service renders - its own title and detail, since the service's were
 * written for its single internal caller.
 */
export interface UpstreamErrorAnswer extends ErrorStatus {
  code: string;
  /** Human-readable and request-specific; the error's `message` falls back to the title without one. */
  detail?: string;
  /** A page about this occurrence, and a page about its type of problem. */
  links?: ErrorLinks;
  /**
   * Reads what the upstream error's `meta` promises into this error's `meta` - omit to render none.
   *
   * It returns what its parse produced, never `upstream` as received: the schema is what keeps a member the service
   * adds later from crossing. `undefined` answers the fallback, because a mapped code missing the data its contract
   * promises is an answer this transport does not recognise.
   */
  meta?: (upstream: Meta | undefined) => Meta | undefined;
}

function toJsonApiError(answer: Omit<UpstreamErrorAnswer, 'meta'>, meta?: Meta): JsonApiError {
  return new JsonApiError({
    status: answer.status,
    title: answer.title,
    code: answer.code,
    detail: answer.detail,
    links: answer.links,
    meta,
  });
}

/**
 * Binds one fronted service's answers and fallback into the function translating its rendered document into this
 * transport's own error, to be thrown so `onError` renders it.
 *
 * The document's FIRST error decides, because `createErrorHandler` renders exactly one per failure. Nothing else of the
 * service's error survives unless an answer's `meta` reads it: its `code` names a namespace this surface's contract
 * never declared, and its `detail` and `source` describe a request this client never sent.
 */
export function createUpstreamErrorTranslator(
  answers: UpstreamErrorMap,
  fallback: Omit<UpstreamErrorAnswer, 'meta'>,
): (document: ErrorDocument) => JsonApiError {
  return (document) => {
    const [upstream] = document.errors;
    const answer: UpstreamErrorAnswer | undefined = upstream?.code === undefined ? undefined : answers[upstream.code];
    if (answer === undefined) {
      return toJsonApiError(fallback);
    }
    if (answer.meta === undefined) {
      return toJsonApiError(answer);
    }
    const meta = answer.meta(upstream?.meta);
    return meta === undefined ? toJsonApiError(fallback) : toJsonApiError(answer, meta);
  };
}
