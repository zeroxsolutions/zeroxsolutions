/**
 * The span port and what a failed unit of work records: the type the failure is grouped by and the exception's
 * log record. A runtime's span adapter lives under its own subpath, as `@zeroxsolutions/telemetry/cloudflare`.
 */
export type { ISpan } from './lib/span/port.js';
export { untracedSpan } from './lib/span/untraced-span.js';
export { errorType } from './lib/error-type.js';
export { exceptionOf } from './lib/exception-record.js';
