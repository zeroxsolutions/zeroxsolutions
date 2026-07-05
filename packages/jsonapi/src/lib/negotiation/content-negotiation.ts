import type { MiddlewareHandler } from 'hono';
import { BASE_ERROR_CODES } from '../errors/error-registry.js';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { JSON_API_MEDIA_TYPE, isJsonApiWithDisallowedParams, parseMediaType } from './media-type.js';

/**
 * Hono middleware enforcing JSON:API v1.1 content negotiation:
 * - **415** if `Content-Type` is the JSON:API media type carrying a parameter other than `ext`/`profile`;
 * - **406** if the `Accept` header names the JSON:API media type but every instance carries such a parameter.
 * On the way out it stamps the JSON:API media type onto the response `Content-Type`.
 */
export function jsonApiContentNegotiation(): MiddlewareHandler {
  return async (c, next) => {
    const contentType = c.req.header('Content-Type');
    if (contentType && isJsonApiWithDisallowedParams(parseMediaType(contentType))) {
      throw new JsonApiError({ code: 'UNSUPPORTED_MEDIA_TYPE', ...BASE_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE });
    }

    const accept = c.req.header('Accept');
    if (accept) {
      const jsonApiAccepts = accept
        .split(',')
        .map(parseMediaType)
        .filter((media) => media.type === JSON_API_MEDIA_TYPE);
      if (jsonApiAccepts.length > 0 && jsonApiAccepts.every(isJsonApiWithDisallowedParams)) {
        throw new JsonApiError({ code: 'NOT_ACCEPTABLE', ...BASE_ERROR_CODES.NOT_ACCEPTABLE });
      }
    }

    await next();
    c.header('Content-Type', JSON_API_MEDIA_TYPE);
  };
}
