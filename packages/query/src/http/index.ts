/**
 * The plain-HTTP spelling: scalars as scalars, structured families as JSON. Nothing here is a grammar - the structure
 * arrives as JSON that zod reads directly, so a family's schema is one `JSON.parse` and a shape, where `../jsonapi`
 * needs a tokenizer for bracket keys no schema can express.
 */
export * from './collection-links.js';
export * from './query-schema.js';
export * from './render-query.js';
