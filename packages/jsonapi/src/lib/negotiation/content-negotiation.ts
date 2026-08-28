import type { MiddlewareHandler } from 'hono';
import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response/jsonapi';
import { negotiateJsonApi } from './negotiate.js';

/**
 * Hono adapter over {@link negotiateJsonApi}: rejects with 415/406 per JSON:API v1.1 content
 * negotiation, then stamps the JSON:API media type onto the response `Content-Type`.
 *
 * @example
 * ```ts
 * app.use('*', jsonApiContentNegotiation()); // one middleware, before the routes
 * ```
 */
export function jsonApiContentNegotiation(): MiddlewareHandler {
  return async (c, next) => {
    const error = negotiateJsonApi(c.req.header('Content-Type'), c.req.header('Accept'));
    if (error) throw error;
    await next();
    c.header('Content-Type', JSON_API_MEDIA_TYPE);
  };
}
