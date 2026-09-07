import { negotiateJsonApi } from '@zeroxsolutions/jsonapi';
import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response/jsonapi';
import type { MiddlewareHandler } from 'hono';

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
 * app.use('*', jsonApiContentNegotiation()); // one middleware, before the routes
 * ```
 */
export function jsonApiContentNegotiation(): MiddlewareHandler {
  return async (c, next) => {
    const contentType = c.req.raw.body === null ? undefined : c.req.header('Content-Type');
    const error = negotiateJsonApi(contentType, c.req.header('Accept'));
    if (error) throw error;
    await next();
    c.header('Content-Type', JSON_API_MEDIA_TYPE);
  };
}
