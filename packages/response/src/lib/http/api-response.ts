import { z } from 'zod';
import { apiErrorSchema } from './api-error.js';

const JSON_MEDIA_TYPE = 'application/json';

/** The OpenAPI response object for a failure status; spread into a route definition's `responses`. */
export function errorResponse(description: string) {
  return {
    description,
    content: { [JSON_MEDIA_TYPE]: { schema: apiErrorSchema } },
  };
}

/** The OpenAPI response object for a single resource - the projection itself is the body. */
export function okResponse<T extends z.ZodType>(description: string, schema: T) {
  return {
    description,
    content: { [JSON_MEDIA_TYPE]: { schema } },
  };
}

/**
 * The OpenAPI response object for a collection, taking the ITEM schema and wrapping it in the carrier.
 * Every list on a surface answers this one shape, which is what makes the carrier a property of the
 * contract rather than of whoever wrote the route - a route that spelled it inline could differ.
 */
export function listResponse<T extends z.ZodType>(description: string, schema: T) {
  return {
    description,
    content: {
      [JSON_MEDIA_TYPE]: {
        schema: z.object({ items: z.array(schema), total: z.number().int() }),
      },
    },
  };
}
