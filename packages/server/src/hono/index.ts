/**
 * The Hono adapters the house ships - the bindings gate, the three the wire spelling decides, and the one
 * that names a request's span. The rules they apply are at the package root.
 */
export { createEnvironment, type EnvironmentOptions } from './environment.js';
export { jsonApiContentNegotiation, NEGOTIATION_RESPONSES } from './content-negotiation.js';
export { createErrorHandler, type ErrorHandlerOptions } from './error-handler.js';
export { jsonApiNotFound, type NotFoundOptions } from './not-found.js';
export { createValidationHook } from './validation-hook.js';
export { traceRequest, type TraceRequestOptions } from './trace-request.js';
