import type { output, ZodObject, ZodType } from 'zod';
import type { CollectionDocument, ResourceDocument } from './document.js';
import { errorDocumentSchema } from './errors/index.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';
import type { JsonApiResource } from './resource.js';

/**
 * An OpenAPI response object for this spelling - one media type, one schema, and the `Retry-After` a
 * refusal that tells its caller how long to wait declares.
 *
 * Exported because a consumer emitting declarations has to NAME it: a route built from these helpers
 * is an exported const whose type mentions it, and a private one fails that emit with TS4023.
 */
export interface JsonApiResponse<S extends ZodType> {
  description: string;
  content: Record<typeof JSON_API_MEDIA_TYPE, { schema: S }>;
  headers?: { 'Retry-After': RetryAfterHeader };
}

/**
 * The `Retry-After` header object a refusal declares: whole seconds, sent on every answer it gives.
 *
 * A type alias, not an interface: `@hono/zod-openapi` types a header as openapi3-ts's `HeaderObject`,
 * which carries an `x-${string}` index signature, and an interface is not assignable to one.
 */
export type RetryAfterHeader = {
  description: string;
  required: true;
  schema: { type: 'integer'; minimum: 1 };
};

const answers = <S extends ZodType>(description: string, schema: S): JsonApiResponse<S> => ({
  description,
  content: { [JSON_API_MEDIA_TYPE]: { schema } },
});

/**
 * The response object for a failure status - the `errors[]` document.
 *
 * @param options.retryAfterSeconds - how long a refused caller is told to wait, in whole seconds.
 *   Pass it only where the refusal always sets `Retry-After`, since the header is declared required.
 * @throws {RangeError} when `retryAfterSeconds` is not a positive integer.
 */
export function errorResponse(
  description: string,
  options?: { retryAfterSeconds: number },
): JsonApiResponse<typeof errorDocumentSchema> {
  const response = answers(description, errorDocumentSchema);
  if (!options) {
    return response;
  }

  const { retryAfterSeconds } = options;
  if (!Number.isInteger(retryAfterSeconds) || retryAfterSeconds < 1) {
    throw new RangeError(`retryAfterSeconds must be a positive integer, got ${retryAfterSeconds}`);
  }

  return {
    ...response,
    headers: {
      'Retry-After': {
        description: `Seconds to wait before calling again: ${retryAfterSeconds}`,
        required: true,
        schema: { type: 'integer', minimum: 1 },
      },
    },
  };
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
