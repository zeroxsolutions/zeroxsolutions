import { z } from 'zod';

/** One offending field of a rejected request body. */
export const fieldErrorSchema = z.object({
  path: z.string(),
  message: z.string(),
});

/** The error body every failure answers with - a machine `code`, a human `message`, `fields` per rejected member. */
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.array(fieldErrorSchema).optional(),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
