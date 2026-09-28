import { negotiateJsonApi } from '@zeroxsolutions/jsonapi';
import { errorResponse, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import type { MiddlewareHandler } from 'hono';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/**
 * Hono adapter over {@link negotiateJsonApi}: rejects with 415/406 per JSON:API v1.1 content
 * negotiation, then labels a JSON:API response body with the JSON:API media type.
 *
 * `Content-Type` is read only where the request carries content - a bodyless `Request` has `body === null`,
 * a write's is a stream - because a header describes a representation and a read route has none, so an
 * unconditional read would cost a client sending a blanket default the whole collection. A write that does
 * carry a body but sent no `Content-Type` reads as `''`, which the negotiator refuses (415): a wildcard never
 * stands in for the one type this surface reads.
 *
 * The response side only labels a body `c.json` left as `application/json` (or with no `Content-Type` at all):
 * a route that answers `c.text(...)` or `c.body(null, 204)` keeps its own header, since neither is a JSON:API
 * document.
 *
 * @example
 * ```ts
 * app.use('*', jsonApiContentNegotiation({ namespace: 'api' })); // one middleware, before the routes
 * ```
 */
export function jsonApiContentNegotiation(
  options: SurfaceVocabulary & { supportedExtensions?: readonly string[] },
): MiddlewareHandler {
  const supported = new Set(options.supportedExtensions ?? []);
  return async (c, next) => {
    // A body sent without a Content-Type is judged as an empty one, which the negotiator refuses.
    const contentType = c.req.raw.body === null ? undefined : (c.req.header('Content-Type') ?? '');
    const error = negotiateJsonApi(contentType, c.req.header('Accept'), options.namespace, supported);
    if (error) throw error;
    await next();
    // `c.json` writes application/json, which is how a document leaves a handler; any other type is not a document.
    const current = c.res.headers.get('Content-Type');
    const unlabelled = current === null || current.split(';')[0]?.trim().toLowerCase() === 'application/json';
    if (c.res.body !== null && unlabelled) c.header('Content-Type', JSON_API_MEDIA_TYPE);
  };
}

/**
 * The refusals {@link jsonApiContentNegotiation} answers with, for a route to spread into its declared
 * responses, so a status the gate gains is declared wherever it is mounted.
 *
 * @example
 * ```ts
 * responses: { 200: okResponse('The place', placeResource), ...NEGOTIATION_RESPONSES, 500: errorResponse('An unhandled failure') }
 * ```
 */
export const NEGOTIATION_RESPONSES = {
  406: errorResponse('The Accept header names no type this surface answers in'),
  415: errorResponse('The Content-Type header names a type this surface does not read'),
} as const;
