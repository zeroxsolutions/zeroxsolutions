/**
 * What both spellings share: the permit-list declaration, the guard that enforces it, the shape a
 * parsed query has, and the plain errors either raises. Import a spelling from `./http` or
 * `./jsonapi` - both produce this same shape, so nothing below the wire knows which was used.
 */
export * from './lib/filter.js';
export * from './lib/sort.js';
export * from './lib/pagination.js';
export * from './lib/query-error.js';
export * from './lib/query-spec.js';
export * from './lib/guard-query.js';
