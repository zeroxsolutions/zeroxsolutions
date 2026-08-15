import { z } from 'zod';

/** One offending field of a rejected request body. */
export const fieldErrorSchema = z.object({
  path: z.string(),
  message: z.string(),
});

/**
 * The error body every transport returns, at every status: a machine-readable `code` a client branches
 * on, a human `message`, and `fields` only where a request was rejected field by field. The HTTP status
 * carries the class of failure, so nothing here repeats it.
 */
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.array(fieldErrorSchema).optional(),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
