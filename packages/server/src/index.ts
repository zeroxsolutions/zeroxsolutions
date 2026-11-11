/**
 * What holds on any stack: the guards' errors, the surface vocabulary and the span naming rule. A framework's
 * adapter lives under its own subpath, as `@zeroxsolutions/server/hono`.
 */
export type { SurfaceVocabulary } from './surface-vocabulary.js';
export { PermissionRefused } from './permission-refused.js';
export { Unauthenticated } from './unauthenticated.js';
export { recordHttpServerSpan, type HttpServerAnswer, type RequestSpan } from './http-server-span.js';
