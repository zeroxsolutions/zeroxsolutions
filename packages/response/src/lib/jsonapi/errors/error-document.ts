import { z } from 'zod';

/** Where in the request a JSON:API error originates (spec: error object `source`). */
export const errorSourceSchema = z
  .object({
    pointer: z.string(),
    parameter: z.string(),
    header: z.string(),
  })
  .partial();
export type ErrorSource = z.infer<typeof errorSourceSchema>;

/** A single JSON:API error object; every member is optional, and nothing here enforces the spec's at-least-one. */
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
export type ErrorObject = z.infer<typeof errorObjectSchema>;

/** A JSON:API error document - a top-level `errors` array of at least one member, which never carries `data`. */
export const errorDocumentSchema = z.object({
  errors: z.array(errorObjectSchema).min(1),
});
export type ErrorDocument = z.infer<typeof errorDocumentSchema>;
