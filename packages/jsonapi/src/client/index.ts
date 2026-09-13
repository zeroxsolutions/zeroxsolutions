/**
 * The client half of the standard: the document a response carries, flattened once, and the failure a caller throws.
 */
export { ApiError } from './api-error.js';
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
