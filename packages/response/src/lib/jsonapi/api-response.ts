import type { ZodType } from 'zod';
import { resourceCollectionDocument, resourceDocument, type DocumentOptions } from './document/index.js';
import { errorDocumentSchema } from './errors/index.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';

/** The OpenAPI response object for a failure status - the `errors[]` document. */
export function errorResponse(description: string): {
  description: string;
  content: Record<typeof JSON_API_MEDIA_TYPE, { schema: typeof errorDocumentSchema }>;
} {
  return {
    description,
    content: { [JSON_API_MEDIA_TYPE]: { schema: errorDocumentSchema } },
  };
}

/** The OpenAPI response object for a single resource - `{ data: resourceObject, included?, ... }`. */
export function okResponse<A extends ZodType>(
  description: string,
  type: string,
  attributes: A,
  options?: DocumentOptions,
): {
  description: string;
  content: Record<typeof JSON_API_MEDIA_TYPE, { schema: ReturnType<typeof resourceDocument<A>> }>;
} {
  return {
    description,
    content: { [JSON_API_MEDIA_TYPE]: { schema: resourceDocument(type, attributes, options) } },
  };
}

/** The OpenAPI response object for a collection - takes the ITEM attributes and wraps them in `{ data: [...] }`. */
export function listResponse<A extends ZodType>(
  description: string,
  type: string,
  attributes: A,
  options?: DocumentOptions,
): {
  description: string;
  content: Record<
    typeof JSON_API_MEDIA_TYPE,
    { schema: ReturnType<typeof resourceCollectionDocument<A>> }
  >;
} {
  return {
    description,
    content: {
      [JSON_API_MEDIA_TYPE]: { schema: resourceCollectionDocument(type, attributes, options) },
    },
  };
}
