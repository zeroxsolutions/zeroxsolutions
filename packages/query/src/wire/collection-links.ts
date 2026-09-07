import { collectionLinksWith, type CollectionLinks } from '../lib/collection-links.js';
import type { RenderableCollectionQuery } from '../lib/collection-query.js';
import { renderCollectionQuery } from './render-query.js';

export type { CollectionLinks };

/** The five pagination links for one page, written in this spelling's `page[offset]` and `page[limit]` family. */
export function collectionLinks<Leaf>(
  path: string,
  query: RenderableCollectionQuery<Leaf>,
  total: number,
): CollectionLinks {
  return collectionLinksWith(renderCollectionQuery, path, query, total);
}
