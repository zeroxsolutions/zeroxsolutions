/** The JSON:API version stamped on every document this package emits; ts-japi's own default is `1.0`. */
export const JSONAPI_VERSION = '1.1';

/** Stamps the top-level `jsonapi.version` to {@link JSONAPI_VERSION} on a serialized document. */
export function withJsonApiVersion<D extends Record<string, unknown>>(doc: D): D {
  const existing = (doc.jsonapi ?? {}) as Record<string, unknown>;
  return { ...doc, jsonapi: { ...existing, version: JSONAPI_VERSION } };
}
