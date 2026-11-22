/**
 * One read's collection document, built step by step on the resource that answers it: the rows, the page, its links
 * and the route's own meta, checked together when it is serialized.
 */
import { collectionLinks, type CollectionLinks } from '@zeroxsolutions/query';
import type { ZodType } from 'zod';
import type { CollectionDocumentFor } from './document.js';
import type { PagedCollectionMeta } from './primitives.js';
import type { LoadContextArguments } from './relationship.js';
import { encodeRow } from './row-codec.js';
import type { CollectionExtras, RequestedDocumentShape, Row } from './serialize.js';

/** A combination of builder steps no document can be built from. Thrown by `serialize`, before any loader runs. */
export class CollectionBuildError extends Error {
  override readonly name = 'CollectionBuildError';
}

/**
 * The half of a guarded collection query the builder reads: the shape of the document, and the window of the page.
 * Structural, so `@zeroxsolutions/query`'s parse result passes straight through.
 */
export interface CollectionRequest extends RequestedDocumentShape {
  offset?: number;
  limit?: number;
}

/** A `meta` member carrying the route's own members, and none where it added nothing. */
type RouteMeta<N> = keyof N extends never ? Record<never, never> : { meta: N };

/**
 * The top-level members a builder's steps give the document: a counted, linked page carries today's GET members; a
 * counted page with no links carries its window in `meta` instead; and the route's own members join either.
 */
export type CollectionMembersOf<P extends boolean, L extends boolean, N> = [P, L] extends [true, true]
  ? { links: CollectionLinks; meta: { total: number } & N }
  : [P] extends [true]
    ? { meta: PagedCollectionMeta & N }
    : [L] extends [true]
      ? { links: CollectionLinks } & RouteMeta<N>
      : RouteMeta<N>;

/**
 * One collection document being built. Each step answers a new builder and leaves the one it was called on as it
 * was, and any step may be called in any order: `serialize` checks the combination.
 *
 * `P` and `L` record whether the page was counted and linked, and `N` the route's own meta members, so the document
 * `serialize` answers is typed off exactly the steps taken.
 */
export interface CollectionBuilder<
  A,
  I extends string,
  G,
  O,
  C,
  P extends boolean = false,
  L extends boolean = false,
  N = Record<never, never>,
> {
  /** Counts the collection, and pages it by the window of the query `collection` was handed. */
  paged(total: number): CollectionBuilder<A, I, G, O, C, true, L, N>;
  /** Adds `self` and the pagination links, each the GET request received with only `page[offset]` changed. */
  linked(
    path: string,
    received: Readonly<Record<string, string | undefined>>,
  ): CollectionBuilder<A, I, G, O, C, P, true, N>;
  /** Adds the route's own top-level meta members; a second call adds more. */
  meta<M extends Record<string, unknown>>(members: M): CollectionBuilder<A, I, G, O, C, P, L, N & M>;
  /**
   * Builds the document.
   *
   * @throws CollectionBuildError where the steps contradict each other or lack what they need, before any loader runs
   * @throws RowEncodingError where the resource's row codec, or a related one, refuses a row
   */
  serialize(
    ...context: LoadContextArguments<C>
  ): Promise<CollectionDocumentFor<A, CollectionMembersOf<P, L, N>, I, G, O>>;
}

/** What the builder needs of the resource it builds on. */
export interface CollectionSource<C> {
  readonly type: string;
  readonly id: ZodType<string, string>;
  readonly row: ZodType | undefined;
  serializeMany(
    rows: Row[],
    extras: CollectionExtras | undefined,
    requested: RequestedDocumentShape | undefined,
    ...context: LoadContextArguments<C>
  ): Promise<unknown>;
}

/** Everything the steps recorded, which `serialize` reads once. */
interface Steps {
  readonly totals: readonly number[];
  readonly requests: readonly (readonly [path: string, received: Readonly<Record<string, string | undefined>>])[];
  readonly meta: Readonly<Record<string, unknown>>;
}

/** Whether two received requests name the same parameters with the same values, in the same order. */
const sameRequest = (
  [path, received]: readonly [string, Readonly<Record<string, string | undefined>>],
  [otherPath, otherReceived]: readonly [string, Readonly<Record<string, string | undefined>>],
): boolean =>
  path === otherPath && JSON.stringify(Object.entries(received)) === JSON.stringify(Object.entries(otherReceived));

/** The document's top-level members, after checking the steps that give them. */
function membersOf(steps: Steps, query: CollectionRequest | undefined): CollectionExtras | undefined {
  const { totals, requests, meta } = steps;
  if (new Set(totals).size > 1) throw new CollectionBuildError('paged() was given two totals');
  if (requests.some((request) => !sameRequest(request, requests[0] ?? request))) {
    throw new CollectionBuildError('linked() was given two requests');
  }
  const [total] = totals;
  const [request] = requests;
  if (request !== undefined && total === undefined) {
    throw new CollectionBuildError('linked() needs paged(total): a last link cannot be written without the total');
  }
  const hasMeta = Object.keys(meta).length > 0;
  if (total === undefined) return hasMeta ? { meta: { ...meta } } : undefined;

  if (typeof query?.offset !== 'number' || typeof query.limit !== 'number') {
    throw new CollectionBuildError("paged() needs the guarded query's offset and limit; collection() was handed none");
  }
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new CollectionBuildError(`paged() takes a non-negative integer total; got ${total}`);
  }
  const written = request === undefined ? ['total', 'page'] : ['total'];
  for (const name of written) {
    if (name in meta) throw new CollectionBuildError(`meta() cannot set "${name}"; paged() writes it`);
  }

  const window = { offset: query.offset, limit: query.limit };
  if (request === undefined) return { meta: { total, page: window, ...meta } };
  return { links: collectionLinks(request[0], request[1], window, total), meta: { total, ...meta } };
}

/** The rows the serializer publishes: each encoded through the resource's row codec where it declares one. */
function wireRows<C>(source: CollectionSource<C>, rows: readonly unknown[]): Row[] {
  const { row, type, id } = source;
  if (row === undefined) return rows as Row[];
  return rows.map((domain) => {
    const encoded = encodeRow(row, domain, `a "${type}" row is no domain row its row codec can encode`);
    if (!id.safeParse(encoded.id).success) {
      throw new CollectionBuildError(
        `a "${type}" row encodes to id "${String(encoded.id)}", which its id schema refuses`,
      );
    }
    return encoded;
  });
}

/** A builder over `rows`, with the steps taken so far. */
export function collectionBuilder<C>(
  source: CollectionSource<C>,
  rows: readonly unknown[],
  query: CollectionRequest | undefined,
  steps: Steps = { totals: [], requests: [], meta: {} },
): CollectionBuilder<unknown, string, unknown, unknown, C, boolean, boolean, Record<string, unknown>> {
  const next = (
    changed: Partial<Steps>,
  ): CollectionBuilder<unknown, string, unknown, unknown, C, boolean, boolean, Record<string, unknown>> =>
    collectionBuilder(source, rows, query, { ...steps, ...changed });
  return {
    paged: (total) => next({ totals: [...steps.totals, total] }),
    linked: (path, received) => next({ requests: [...steps.requests, [path, received]] }),
    meta: (members) => next({ meta: { ...steps.meta, ...members } }),
    serialize: async (...context) => {
      const members = membersOf(steps, query);
      // The document is typed by the interface the resource answers; this is the one place that builds it.
      return (await source.serializeMany(wireRows(source, rows), members, query, ...context)) as never;
    },
  };
}
