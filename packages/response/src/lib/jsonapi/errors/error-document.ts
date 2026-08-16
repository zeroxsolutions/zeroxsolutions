import { z } from 'zod';

/** Where in the request a JSON:API error originates (spec: error object `source`). */
export const errorSourceSchema = z
  .object({
    pointer: z.string(),
    parameter: z.string(),
    header: z.string(),
  })
  .partial();
/** Locates where an error originates — inferred from {@link errorSourceSchema}. */
export type ErrorSource = z.infer<typeof errorSourceSchema>;

/** A single JSON:API error object (spec §errors); every member is optional but at least one is present. */
export const errorObjectSchema = z
  .object({
    id: z.string(),
    links: z.object({ about: z.string(), type: z.string() }).partial(),
    status: z.string(),
    code: z.string(),
    title: z.string(),
    detail: z.string(),
    source: errorSourceSchema,
    meta: z.record(z.string(), z.unknown()),
  })
  .partial();
/** A single JSON:API error object — inferred from {@link errorObjectSchema}. */
export type ErrorObject = z.infer<typeof errorObjectSchema>;

/** A JSON:API error document: a non-empty top-level `errors` array (never coexists with `data`). */
export const errorDocumentSchema = z.object({
  errors: z.array(errorObjectSchema).min(1),
});
/** A JSON:API error document — inferred from {@link errorDocumentSchema}. */
export type ErrorDocument = z.infer<typeof errorDocumentSchema>;
