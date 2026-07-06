import { errorDocumentSchema } from '../errors/error-document.js';

/**
 * An OpenAPI response object for a failure status — the JSON:API `errors[]` document
 * (`application/vnd.api+json`). Spread into a route definition's `responses` under the status code.
 *
 * @param description - the human-readable response description shown in the OpenAPI document
 */
export function errorResponse(description: string) {
  return {
    description,
    content: { 'application/vnd.api+json': { schema: errorDocumentSchema } },
  };
}
