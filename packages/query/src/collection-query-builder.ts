import type { ClientCollectionQuery } from './client-query.js';
import type { CollectionQueryInput } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

/**
 * A query a client sends, checked against the permit list `P` it is written for and rendered as the parameters the
 * route reads. `P` is the gateway's own permit list, imported as a type, so nothing of the gateway reaches the bundle.
 * The result is the route's own query input, so hono takes it uncast.
 */
export function collectionQuery<P>(query: ClientCollectionQuery<P>): CollectionQueryInput<P> {
  // Sound: the renderer writes only keys and values the permit list names, which is what the input type enumerates.
  return renderCollectionQuery<P>(query) as CollectionQueryInput<P>;
}
