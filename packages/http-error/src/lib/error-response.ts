import { apiErrorSchema } from './api-error.js';

/** The OpenAPI response object for a failure status; spread into a route definition's `responses`. */
export function errorResponse(description: string) {
  return {
    description,
    content: { 'application/json': { schema: apiErrorSchema } },
  };
}
