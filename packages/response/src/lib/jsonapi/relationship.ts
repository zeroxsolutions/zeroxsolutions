import { z } from 'zod';
import { linkSchema } from './links.js';

/** A resource identifier object - the `{ type, id }` linkage that points at another resource. */
export const resourceIdentifierSchema = z.object({
  type: z.string(),
  id: z.string(),
});
/** A type-and-id resource identifier - inferred from {@link resourceIdentifierSchema}. */
export type ResourceIdentifier = z.infer<typeof resourceIdentifierSchema>;

/** A relationship: linkage (`data`) to null, one, or many resources, with optional links + meta. */
export const relationshipSchema = z.object({
  data: z.union([resourceIdentifierSchema, z.array(resourceIdentifierSchema), z.null()]).optional(),
  links: z.object({ self: linkSchema.optional(), related: linkSchema.optional() }).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
/** A resource relationship - inferred from {@link relationshipSchema}. */
export type Relationship = z.infer<typeof relationshipSchema>;
