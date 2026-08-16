/**
 * The plain-HTTP spelling: scalars as scalars, structured families as JSON.
 *
 * Nothing here is a grammar. The structure arrives as JSON, which zod reads directly, so a family's
 * schema is one `JSON.parse` and a shape - which is the whole difference from `../jsonapi`, whose
 * bracket keys no schema can express.
 */
export * from './query-schema.js';
export * from './render-query.js';
