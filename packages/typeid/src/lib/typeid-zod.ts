import { z } from 'zod';
import { decode, tryDecode } from './codec.js';

/**
 * A zod schema for a boundary (path or body) TypeID of `prefix`: it validates the input is a
 * well-formed TypeID carrying that prefix and transforms it to the raw uuid v7 for the domain.
 */
export function typeIdSchema(prefix: string) {
  return z
    .string()
    .refine((value) => tryDecode(prefix, value).ok, {
      message: `Invalid TypeID (expected prefix "${prefix}")`,
    })
    .transform((value) => decode(prefix, value));
}
