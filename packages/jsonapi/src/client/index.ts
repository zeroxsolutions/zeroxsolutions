/**
 * The client half of the standard: the document a response carries, flattened once, the document a write sends, the
 * failure a caller throws, read off the response that refused it, and the field each of its error objects is drawn
 * under.
 */
export { ResponseError, errorOf } from './response-error.js';
export { refusalsByField, refusalsOf, type Refused } from './refusals.js';
export { deserializeDocument } from './deserialize.js';
export {
  readCollection,
  readRelated,
  readRelatedList,
  readResource,
  type Collection,
  type CollectionOf,
  type Resource,
  type ResourceOf,
} from './read-document.js';
export { toRequestDocument, type RelationshipInput, type ToRequestDocument } from './request-document.js';
