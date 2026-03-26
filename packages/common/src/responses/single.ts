import { z, type ZodType } from 'zod';

export function singleResponseSchema<T extends ZodType>(itemSchema: T) {
  return z.object({
    data: itemSchema,
  });
}

export interface SingleResponse<T> {
  data: T;
}
