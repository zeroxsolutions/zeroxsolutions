import { JSON_API_VERSION } from '../media-type.js';
import { errorDocumentSchema, type ErrorDocument, type ErrorObject } from './error-document.js';
import { JsonApiError } from './jsonapi-error.js';

/** Projects a {@link JsonApiError} onto a JSON:API error object (status stringified per spec), each optional member where set. */
export function toErrorObject(error: JsonApiError): ErrorObject {
  return {
    ...(error.links !== undefined ? { links: error.links } : {}),
    status: String(error.status),
    code: error.code,
    title: error.title,
    ...(error.detail !== undefined ? { detail: error.detail } : {}),
    ...(error.source !== undefined ? { source: error.source } : {}),
    ...(error.meta !== undefined ? { meta: error.meta } : {}),
  };
}

/**
 * Renders one or more errors as a validated JSON:API error document, stamped with the spec version it is written to.
 *
 * @throws a `ZodError` on an empty array, which is not a legal error document
 */
export function toErrorDocument(errors: ErrorObject | JsonApiError | (ErrorObject | JsonApiError)[]): ErrorDocument {
  const list = Array.isArray(errors) ? errors : [errors];
  const objects = list.map((error) => (error instanceof JsonApiError ? toErrorObject(error) : error));
  return errorDocumentSchema.parse({ errors: objects, jsonapi: { version: JSON_API_VERSION } });
}

/** @deprecated Use {@link toErrorDocument}. */
export const buildErrorDocument = toErrorDocument;
