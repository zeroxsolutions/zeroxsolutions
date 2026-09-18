import type { output, ZodObject, ZodType } from 'zod';
import type { CollectionDocument, ResourceDocument } from './document.js';
import { errorDocumentSchema } from './errors/index.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';
import type { JsonApiResource } from './resource.js';

/**
 * An OpenAPI response object for this spelling - one media type, one schema.
 *
 * Exported because a consumer emitting declarations has to NAME it: a route built from these helpers
 * is an exported const whose type mentions it, and a private one fails that emit with TS4023.
 */
export interface JsonApiResponse<S extends ZodType> {
  description: string;
  content: Record<typeof JSON_API_MEDIA_TYPE, { schema: S }>;
}

const answers = <S extends ZodType>(description: string, schema: S): JsonApiResponse<S> => ({
  description,
  content: { [JSON_API_MEDIA_TYPE]: { schema } },
});

/** The response object for a failure status - the `errors[]` document. */
export function errorResponse(description: string): JsonApiResponse<typeof errorDocumentSchema> {
  return answers(description, errorDocumentSchema);
}

/** The response object for a single resource, off the resource's own declaration. */
export function okResponse<A extends ZodObject, C = unknown>(
  description: string,
  resource: JsonApiResource<A, C>,
): JsonApiResponse<ZodType<ResourceDocument<output<A>>>> {
  return answers(description, resource.document);
}

/** The response object for a collection, off the resource's own declaration. */
export function listResponse<A extends ZodObject, C = unknown>(
  description: string,
  resource: JsonApiResource<A, C>,
): JsonApiResponse<ZodType<CollectionDocument<output<A>>>> {
  return answers(description, resource.collectionDocument);
}
