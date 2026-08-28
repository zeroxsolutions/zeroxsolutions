import type { ResourceSerializer } from './create-serializer.js';
import { withJsonApiVersion } from './jsonapi-version.js';

/**
 * Serializes one row into a single-resource JSON:API document - `{ jsonapi, data }`.
 *
 * @param data - the row to serialize; its `id` member becomes the resource id
 */
export async function serializeResource(
  serializer: ResourceSerializer,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const doc = await serializer.serialize(data);
  return withJsonApiVersion(doc as Record<string, unknown>);
}
