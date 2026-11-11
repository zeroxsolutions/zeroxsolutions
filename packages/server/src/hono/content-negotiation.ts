import { negotiateJsonApi } from '@zeroxsolutions/jsonapi';
import { errorResponse, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import type { MiddlewareHandler } from 'hono';
import type { SurfaceVocabulary } from '../surface-vocabulary.js';

/**
 * Hono adapter over {@link negotiateJsonApi}: rejects with 415/406 per JSON:API v1.1 content
 * negotiation, then labels a JSON:API response body with the JSON:API media type.
 *
 * The decision reads the two headers and never the body. A runtime decides for itself whether a bodyless
 * request has a `body`: workerd hands every POST a stream, empty or not, so a decision keyed on the body
 * refused every bodyless POST there while passing it under Node.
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
    // JSON:API v1.1: a server supporting the ext or profile parameters SHOULD name Accept in Vary. It is set
    // before the decision so a refusal, which the error handler answers, carries it too.
    c.header('Vary', 'Accept', { append: true });
    const error = negotiateJsonApi(c.req.header('Content-Type'), c.req.header('Accept'), options.namespace, supported);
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
  406: errorResponse(
    'Every JSON:API media type the Accept header names carries a parameter this surface does not answer',
  ),
  415: errorResponse(
    'The JSON:API media type in the Content-Type header carries a parameter this surface does not read',
  ),
} as const;
