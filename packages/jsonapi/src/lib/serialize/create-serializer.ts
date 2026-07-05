import { Serializer, type SerializerOptions } from 'ts-japi';

/** A ts-japi serializer over rows shaped as string-keyed records. */
export type ResourceSerializer = Serializer<Record<string, unknown>>;

/**
 * Builds a ts-japi serializer for a resource `type`. Pass `projection` to select which attributes
 * are emitted (the static field set); dynamic sparse fieldsets are applied per request downstream.
 *
 * @param type - the resource type (e.g. `'students'`)
 * @param options - ts-japi serializer options (projection, relators, linkers, metaizers, …)
 */
export function createSerializer(
  type: string,
  options?: Partial<SerializerOptions<Record<string, unknown>>>,
): ResourceSerializer {
  return new Serializer<Record<string, unknown>>(type, options);
}
