import { BASE_ERROR_CODES } from '../errors/error-registry.js';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { JSON_API_MEDIA_TYPE, isJsonApiWithDisallowedParams, parseMediaType } from './media-type.js';

/**
 * Framework-neutral JSON:API v1.1 content-negotiation decision computed from request headers:
 * - **415** if `Content-Type` is the JSON:API media type carrying a parameter other than `ext`/`profile`;
 * - **406** if the `Accept` header names the JSON:API media type but every instance carries such a parameter.
 *
 * @returns the {@link JsonApiError} to reject with, or `null` when negotiation passes
 */
export function negotiateJsonApi(
  contentType: string | undefined,
  accept: string | undefined,
): JsonApiError | null {
  if (contentType && isJsonApiWithDisallowedParams(parseMediaType(contentType))) {
    return new JsonApiError({ code: 'UNSUPPORTED_MEDIA_TYPE', ...BASE_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE });
  }

  if (accept) {
    const jsonApiAccepts = accept
      .split(',')
      .map(parseMediaType)
      .filter((media) => media.type === JSON_API_MEDIA_TYPE);
    if (jsonApiAccepts.length > 0 && jsonApiAccepts.every(isJsonApiWithDisallowedParams)) {
      return new JsonApiError({ code: 'NOT_ACCEPTABLE', ...BASE_ERROR_CODES.NOT_ACCEPTABLE });
    }
  }

  return null;
}
