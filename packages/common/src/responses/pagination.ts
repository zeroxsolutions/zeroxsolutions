import { z, type ZodType } from 'zod';

export function paginatedResponseSchema<T extends ZodType>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    count: z.number().int().nonnegative(),
  });
}

export interface PaginatedResponse<T> {
  data: T[];
  count: number;
}
