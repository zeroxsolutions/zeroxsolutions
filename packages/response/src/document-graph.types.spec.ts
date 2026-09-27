import { z } from 'zod';
import type { Fieldsets, IncludePath, ReachableType } from './document-graph.js';
import { jsonApiResource } from './resource.js';
import { toMany, toOne, type RelatedResource } from './relationship.js';

const media = jsonApiResource('media', z.object({ url: z.string(), kind: z.string() }));
const places = jsonApiResource('places', z.object({ name: z.string(), openState: z.object({ status: z.string() }) }), {
  relationships: {
    media: toMany(
      () => media,
      (row) => row['media'],
    ),
  },
});
const items = jsonApiResource('items', z.object({ startsAt: z.string() }), {
  relationships: {
    place: toOne(
      () => places,
      (row) => row['place'],
    ),
  },
});
const trips = jsonApiResource('trips', z.object({ name: z.string() }), {
  relationships: {
    items: toMany(
      () => items,
      (row) => row['items'],
    ),
  },
});

type Paths = IncludePath<typeof trips>;
const paths: Paths[] = ['items', 'items.place', 'items.place.media'];
// @ts-expect-error - `items` has no `media` relationship
const wrongPath: Paths = 'items.media';
// @ts-expect-error - three relationships deep is past a depth of 2
const tooDeep: IncludePath<typeof trips, 2> = 'items.place.media';

const types: ReachableType<typeof trips>[] = ['trips', 'items', 'places', 'media'];

const fieldsets: Fieldsets<typeof trips> = {
  trips: ['name', 'items'],
  places: ['name', 'openState'],
  media: [],
};
// @ts-expect-error - a fieldset names members, never a path into one
const pathInFieldset: Fieldsets<typeof trips> = { places: ['openState.status'] };
// @ts-expect-error - `media` declares no relationship, so its fieldset names its attributes alone
const noSuchField: Fieldsets<typeof trips> = { media: ['bogus'] };
// @ts-expect-error - `regions` is not reachable from `trips`
const unreachable: Fieldsets<typeof trips> = { regions: ['name'] };

// A pair naming each other: the annotated edge contributes its own name and nothing below it.
const authors = jsonApiResource('authors', z.object({ name: z.string() }), {
  relationships: {
    books: toMany(
      (): RelatedResource => books,
      (row) => row['books'],
    ),
  },
});
const books = jsonApiResource('books', z.object({ title: z.string() }), {
  relationships: {
    author: toOne(
      () => authors,
      (row) => row['author'],
    ),
  },
});
const cyclePaths: IncludePath<typeof books>[] = ['author', 'author.books'];
// @ts-expect-error - the wide edge contributes its own name and nothing below it
const pastWideEdge: IncludePath<typeof books> = 'author.books.author';
// @ts-expect-error - the wide edge does not widen the fieldsets to any type name
const wideFieldset: Fieldsets<typeof books> = { anything: ['x'] };

// A root typed as the wide `RelatedResource` knows no relationship names, so any path is one it might answer.
const wideRootPaths: string extends IncludePath<RelatedResource> ? true : false = true;

describe('document graph types', () => {
  it('costs nothing at runtime', () => {
    void [
      trips,
      paths,
      wrongPath,
      tooDeep,
      types,
      fieldsets,
      pathInFieldset,
      noSuchField,
      unreachable,
      cyclePaths,
      pastWideEdge,
      wideFieldset,
      wideRootPaths,
    ];
    expect(true).toBe(true);
  });
});
