/**
 * The client half of the standard: the document a response carries, flattened once, the document a write sends, and
 * the failure a caller throws, read off the response that refused it.
 */
export { ResponseError, errorOf } from './response-error.js';
export { deserializeDocument } from './deserialize.js';
export {
  readCollection,
  readRelated,
  readResource,
  type Collection,
  type CollectionOf,
  type Resource,
  type ResourceOf,
} from './read-document.js';
export { toRequestDocument, type RelationshipInput, type ToRequestDocument } from './request-document.js';
