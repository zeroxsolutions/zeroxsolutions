/**
 * What both spellings share - the permit-list, the guard enforcing it, the parsed shape, and the errors either raises.
 * `./http` and `./jsonapi` both produce this shape, so nothing below the wire knows which spelling a client used.
 */
export * from './lib/filter.js';
export * from './lib/sort.js';
export * from './lib/pagination.js';
export * from './lib/query-error.js';
export * from './lib/query-permits.js';
export * from './lib/collection-query.js';
export * from './lib/resource-query.js';
export * from './lib/collection-links.js';
export * from './lib/guard-query.js';
