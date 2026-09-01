import type { ZodObject, ZodType } from 'zod';
import { errorDocumentSchema } from './errors/index.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';
import type { JsonApiResource } from './resource.js';

/** An OpenAPI response object for this spelling - one media type, one schema. */
interface JsonApiResponse<S extends ZodType> {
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
export function okResponse(description: string, resource: JsonApiResource<ZodObject>): JsonApiResponse<ZodType> {
  return answers(description, resource.document);
}

/** The response object for a collection, off the resource's own declaration. */
export function listResponse(description: string, resource: JsonApiResource<ZodObject>): JsonApiResponse<ZodType> {
  return answers(description, resource.collectionDocument);
}
