import { errorDocumentSchema, type ErrorDocument, type ErrorObject } from './error-document.js';
import { JsonApiError } from './jsonapi-error.js';

/** Projects a {@link JsonApiError} onto a JSON:API error object (status stringified per spec). */
export function toErrorObject(error: JsonApiError): ErrorObject {
  return {
    status: String(error.status),
    code: error.code,
    title: error.title,
    ...(error.message && error.message !== error.title ? { detail: error.message } : {}),
    ...(error.source ? { source: error.source } : {}),
  };
}

/** Either a ready error object or a {@link JsonApiError} to project into one. */
export type ErrorLike = ErrorObject | JsonApiError;

/**
 * Builds a validated JSON:API error document from one or more errors.
 *
 * @param errors - an error object / JsonApiError, or an array to collect (e.g. per-field validation)
 */
export function buildErrorDocument(errors: ErrorLike | ErrorLike[]): ErrorDocument {
  const list = Array.isArray(errors) ? errors : [errors];
  const objects = list.map((error) => (error instanceof JsonApiError ? toErrorObject(error) : error));
  return errorDocumentSchema.parse({ errors: objects });
}
