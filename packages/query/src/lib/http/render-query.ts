import type { RenderableCollectionQuery } from '../query-spec.js';

/**
 * Renders a composed query into the flat map a caller sends - the mirror of `collectionQuerySchema`,
 * so what this writes is exactly what that accepts.
 *
 * Structured families cross JSON-encoded and scalars cross as themselves. There is no grammar to
 * emit and no labels to allocate: the tree goes out as the tree, which is the whole difference
 * between this spelling and a bracket one.
 */
export function renderCollectionQuery(query: RenderableCollectionQuery): Record<string, string> {
  const rendered: Record<string, string> = {};
  if (query.offset !== undefined) rendered['offset'] = String(query.offset);
  if (query.limit !== undefined) rendered['limit'] = String(query.limit);
  if (query.sort?.length) rendered['sort'] = JSON.stringify(query.sort);
  if (query.filter?.length) rendered['filter'] = JSON.stringify(query.filter);
  if (query.include?.length) rendered['include'] = JSON.stringify(query.include);
  if (query.fields && Object.keys(query.fields).length > 0) rendered['fields'] = JSON.stringify(query.fields);
  return rendered;
}
