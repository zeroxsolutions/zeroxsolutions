import type { ResourceSerializer } from './create-serializer.js';
import { withJsonApiVersion } from './jsonapi-version.js';

/**
 * Serializes one row into a single-resource JSON:API document (`{ jsonapi, data }`).
 *
 * @param serializer - a serializer from {@link createSerializer}
 * @param data - the row to serialize (its `id` becomes the resource id)
 */
export async function serializeResource(
  serializer: ResourceSerializer,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const doc = await serializer.serialize(data);
  return withJsonApiVersion(doc as Record<string, unknown>);
}
