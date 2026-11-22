/**
 * The response half of the HTTP contract, in the one wire spelling this house answers: a JSON:API document.
 */
export {
  errorResponse,
  listResponse,
  okResponse,
  type JsonApiResponse,
  type RetryAfterHeader,
} from './api-response.js';
export {
  CollectionBuildError,
  type CollectionBuilder,
  type CollectionMembersOf,
  type CollectionRequest,
} from './collection-builder.js';
export { createdResponse } from './created-response.js';
export type {
  CollectionDocument,
  CollectionDocumentFor,
  Relationship,
  ResourceDocument,
  ResourceObject,
} from './document.js';
export * from './document-graph.js';
export { declaredDocumentShape } from './document-shape.js';
export {
  createDomainErrorResolver,
  defineErrorMap,
  errorEntry,
  type DomainErrorAnswer,
  type DomainErrorEntry,
} from './domain-error-resolver.js';
export type { DomainErrorMap, ErrorClass, UpstreamErrorMap } from './error-map.js';
export {
  BASE_ERROR_CODES,
  errorDocumentSchema,
  JsonApiError,
  toErrorDocument,
  toErrorObject,
  type ErrorDocument,
  type ErrorLinks,
  type ErrorObject,
  type ErrorSource,
  type ErrorStatus,
  type JsonApiErrorInit,
  type ResolvedError,
} from './errors/index.js';
export {
  createJsonApiErrors,
  type CodedDomainErrorAnswer,
  type CodedUpstreamErrorAnswer,
  type ErrorAnswer,
  type JsonApiErrors,
} from './json-api-errors.js';
export { JSON_API_MEDIA_TYPE } from './media-type.js';
export {
  countedCollectionMetaSchema,
  offsetPaginationLinksSchema,
  pagedCollectionMetaSchema,
  type PagedCollectionMeta,
} from './primitives.js';
export type {
  JsonApiObject,
  Link,
  Meta,
  PaginationLinks,
  RelationshipLinks,
  ResourceIdentifier,
  ResourceLinks,
  TopLevelLinks,
} from './primitives.js';
export {
  toMany,
  toOne,
  type LoadContextArguments,
  type RelatedResource,
  type RelationshipDef,
  type RelationshipLoader,
  type RelationshipOptions,
} from './relationship.js';
export {
  jsonApiResource,
  type CollectionDocumentOf,
  type CollectionRowOf,
  type JsonApiResource,
  type ResourceDocumentOf,
  type ResourceMeta,
  type ResourceOptions,
} from './resource.js';
export { RowEncodingError } from './row-codec.js';
export type { CollectionExtras, LoadedRows, RequestedDocumentShape, ResourceSerializer, Row } from './serialize.js';
export { createUpstreamErrorTranslator, type UpstreamErrorAnswer } from './upstream-error.js';
export {
  readRequestDocument,
  requestDocumentSchema,
  type AttributeName,
  type LinkageExtras,
  type ReadRequestDocument,
  type RelationshipName,
  type RequestDocument,
  type RequestDocumentSchema,
  type RequestMode,
  type ResourceObjectExtras,
  type WritableResource,
} from './request-document.js';
export { RequestConflict, RequestForbidden } from './request-refusal.js';
