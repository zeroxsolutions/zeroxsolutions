import { z } from 'zod';
import { apiErrorSchema } from './api-error.js';

const JSON_MEDIA_TYPE = 'application/json';

/** The OpenAPI response object for a failure status, assigned to a status key in a route's `responses`. */
export function errorResponse(description: string): {
  description: string;
  content: Record<typeof JSON_MEDIA_TYPE, { schema: typeof apiErrorSchema }>;
} {
  return {
    description,
    content: { [JSON_MEDIA_TYPE]: { schema: apiErrorSchema } },
  };
}

/** The OpenAPI response object for a single resource - the projection itself is the body. */
export function okResponse<T extends z.ZodType>(
  description: string,
  schema: T,
): { description: string; content: Record<typeof JSON_MEDIA_TYPE, { schema: T }> } {
  return {
    description,
    content: { [JSON_MEDIA_TYPE]: { schema } },
  };
}

/** The OpenAPI response object for a collection - takes the ITEM schema, wraps it in the `{ items, total }` carrier. */
export function listResponse<T extends z.ZodType>(
  description: string,
  schema: T,
): {
  description: string;
  content: Record<
    typeof JSON_MEDIA_TYPE,
    { schema: z.ZodObject<{ items: z.ZodArray<T>; total: z.ZodNumber }, z.core.$strip> }
  >;
} {
  return {
    description,
    content: {
      [JSON_MEDIA_TYPE]: {
        schema: z.object({ items: z.array(schema), total: z.number().int() }),
      },
    },
  };
}
