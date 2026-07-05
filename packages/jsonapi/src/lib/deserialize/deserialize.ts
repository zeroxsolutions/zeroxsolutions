import { Jsona } from 'jsona';

const formatter = new Jsona();

/**
 * Flattens a JSON:API document into plain model object(s) — `{ id, ...attributes }` — via jsona.
 * Returns a single model or an array, mirroring the document's `data`.
 *
 * @param document - a JSON:API document (single-resource or collection)
 */
export function deserializeDocument<T = unknown>(document: unknown): T {
  return formatter.deserialize(document as never) as T;
}
