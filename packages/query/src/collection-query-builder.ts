import type { ClientCollectionQuery } from './client-query.js';
import { renderCollectionQuery } from './render-query.js';

/**
 * A query a client sends, checked against the permit list `P` it is written for and rendered as the parameters the
 * route reads. `P` is the gateway's own permit list, imported as a type, so nothing of the gateway reaches the bundle.
 */
export function collectionQuery<P>(query: ClientCollectionQuery<P>): Record<string, string> {
  return renderCollectionQuery<P>(query);
}
