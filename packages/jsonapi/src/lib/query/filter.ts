/**
 * Parses the JSON:API `filter` param — a JSON-encoded array of house filter values (`FilterValue[]`).
 * Operator-level validation is deferred to the owning service's query schema.
 *
 * @throws {@link TypeError} when `filter` is not a JSON-encoded array (a {@link SyntaxError} propagates from invalid JSON)
 */
export function parseFilter(filter: string | undefined): unknown[] {
  if (!filter) return [];
  const parsed: unknown = JSON.parse(filter);
  if (!Array.isArray(parsed)) {
    throw new TypeError('The `filter` query parameter must be a JSON-encoded array.');
  }
  return parsed;
}
