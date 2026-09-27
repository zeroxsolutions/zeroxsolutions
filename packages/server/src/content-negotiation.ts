import { negotiateJsonApi } from '@zeroxsolutions/jsonapi';
import { errorResponse, JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import type { MiddlewareHandler } from 'hono';
import type { SurfaceVocabulary } from './surface-vocabulary.js';

/**
 * Hono adapter over {@link negotiateJsonApi}: rejects with 415/406 per JSON:API v1.1 content
 * negotiation, then stamps the JSON:API media type onto the response `Content-Type`.
 *
 * `Content-Type` is read only where the request carries content - a bodyless `Request` has `body === null`,
 * a write's is a stream - because a header describes a representation and a read route has none, so an
 * unconditional read would cost a client sending a blanket default the whole collection.
 *
 * @example
 * ```ts
 * app.use('*', jsonApiContentNegotiation({ namespace: 'api' })); // one middleware, before the routes
 * ```
 */
export function jsonApiContentNegotiation(options: SurfaceVocabulary): MiddlewareHandler {
  return async (c, next) => {
    const contentType = c.req.raw.body === null ? undefined : c.req.header('Content-Type');
    const error = negotiateJsonApi(contentType, c.req.header('Accept'), options.namespace);
    if (error) throw error;
    await next();
    c.header('Content-Type', JSON_API_MEDIA_TYPE);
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
