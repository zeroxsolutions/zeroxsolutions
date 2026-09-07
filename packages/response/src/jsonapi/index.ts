export * from './api-response.js';
export * from './document.js';
export * from './document-shape.js';
export * from './domain-error-resolver.js';
export * from './errors/index.js';
export * from './media-type.js';
export * from './primitives.js';
export * from './relationship.js';
export * from './resource.js';
export * from './serialize.js';
export * from './upstream-error.js';
// Re-exported so this subpath's declarations are self-contained: `defineErrorMap` returns `ErrorMap<ErrorMeta>`.
export type { ErrorClass, ErrorMap } from '../lib/shared/error-map.js';
export type { UpstreamErrorMap } from '../lib/shared/upstream-error-map.js';
