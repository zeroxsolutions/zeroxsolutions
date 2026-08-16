import type { ZodType } from 'zod';
import { resourceCollectionDocument, resourceDocument, type DocumentOptions } from './document/index.js';
import { errorDocumentSchema } from './errors/index.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';

/** The OpenAPI response object for a failure status - the `errors[]` document. */
export function errorResponse(description: string) {
  return {
    description,
    content: { [JSON_API_MEDIA_TYPE]: { schema: errorDocumentSchema } },
  };
}

/**
 * The OpenAPI response object for a single resource - `{ data: resourceObject, included?, ... }`.
 *
 * Unlike the plain spelling this also takes the resource `type`, because the envelope carries it and a
 * plain body has nowhere to put it. That is the one place the two subpaths are not interchangeable: a
 * product picks its spelling once and writes every route against it.
 *
 * @param type - the JSON:API resource type name stamped on every resource object
 * @param attributes - the entity's attributes schema, derived from its row DTO
 */
export function okResponse<A extends ZodType>(
  description: string,
  type: string,
  attributes: A,
  options?: DocumentOptions,
) {
  return {
    description,
    content: { [JSON_API_MEDIA_TYPE]: { schema: resourceDocument(type, attributes, options) } },
  };
}

/**
 * The OpenAPI response object for a collection - `{ data: resourceObject[], links?, ... }`, taking the
 * ITEM attributes and wrapping them, so no route restates the carrier.
 *
 * @param type - the JSON:API resource type name stamped on every resource object
 * @param attributes - the entity's attributes schema, derived from its row DTO
 */
export function listResponse<A extends ZodType>(
  description: string,
  type: string,
  attributes: A,
  options?: DocumentOptions,
) {
  return {
    description,
    content: {
      [JSON_API_MEDIA_TYPE]: { schema: resourceCollectionDocument(type, attributes, options) },
    },
  };
}
