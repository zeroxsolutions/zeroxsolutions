import { z } from 'zod';
import { jsonApiResource } from './resource.js';
import { toMany, toOne, type ContextOf, type RelationshipLoader } from './relationship.js';

interface Load {
  readonly token: string;
}

const media = jsonApiResource('media', z.object({ url: z.string() }));
const loadPlaces: RelationshipLoader<Load> = async () => [];
const places = jsonApiResource('places', z.object({ name: z.string() }), {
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
      (row) => row['placeId'],
      { load: loadPlaces },
    ),
  },
});

const itemsType: 'items' = items.type;
const placeType: 'places' = items.relationships.place.related().type;
const mediaType: 'media' = items.relationships.place.related().relationships.media.related().type;
// @ts-expect-error - the type name is a literal, not any string
const wrongType: 'places' = items.type;

/**
 * Whether A and B are the identical type, not merely each assignable to the other - which is what
 * catches `any` where a real type was meant: `any extends X ? 1 : 2` resolves to `1 | 2` for any
 * concrete X, so this only matches when both sides are `any` too.
 */
type IsExact<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

// Case A: a loader-less edge to a resource whose OWN loader carries a context - the context must come
// from the pointed-to resource, since this edge declares no loader of its own.
interface ChainContext {
  readonly leaves: string;
}
const loadLeaf: RelationshipLoader<ChainContext> = async () => [];
const leaf = jsonApiResource('leaf', z.object({ name: z.string() }));
const branch = jsonApiResource('branch', z.object({ name: z.string() }), {
  relationships: {
    leaf: toOne(
      () => leaf,
      (row) => row['leafId'],
      { load: loadLeaf },
    ),
  },
});
const trunk = jsonApiResource('trunk', z.object({ name: z.string() }), {
  relationships: {
    branch: toMany(
      () => branch,
      (row) => row['branches'],
    ),
  },
});
const checkChained: IsExact<ContextOf<typeof trunk>, ChainContext> = true;
const trunkType: 'trunk' = trunk.type;

// Case F: a loader-less edge next to a loaded one, on the SAME resource - the loader-less edge must not
// widen the resource's own context to `any` or `unknown`.
interface MixedContext {
  readonly token: string;
}
const loadMixedPlace: RelationshipLoader<MixedContext> = async () => [];
const mixedMedia = jsonApiResource('mixed-media', z.object({ url: z.string() }));
const mixedPlaces = jsonApiResource('mixed-places', z.object({ name: z.string() }));
const mixed = jsonApiResource('mixed', z.object({ name: z.string() }), {
  relationships: {
    media: toMany(
      () => mixedMedia,
      (row) => row['media'],
    ),
    place: toOne(
      () => mixedPlaces,
      (row) => row['placeId'],
      { load: loadMixedPlace },
    ),
  },
});
const checkMixed: IsExact<ContextOf<typeof mixed>, MixedContext> = true;
const mixedType: 'mixed' = mixed.type;

const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
// @ts-expect-error a row's id is a string
void orgs.serialize({ id: 1, name: 'A' }).catch(() => undefined);

// Both calls below also throw at runtime (Task 5's own guard), which the type error alone does not stop
// vitest from executing; the try/catch keeps this file importable while `@ts-expect-error` checks the type.
try {
  // @ts-expect-error an attribute cannot be named id
  jsonApiResource('things', z.object({ id: z.string() }));
} catch {
  /* exercised by resource.spec.ts */
}
try {
  // @ts-expect-error an attribute and a relationship cannot share a name
  jsonApiResource('things', z.object({ org: z.string() }), {
    relationships: {
      org: toOne(
        () => orgs,
        () => null,
      ),
    },
  });
} catch {
  /* exercised by resource.spec.ts */
}

describe('resource literals', () => {
  it('keeps the runtime values', () => {
    void [wrongType, checkChained, checkMixed];
    expect([itemsType, placeType, mediaType, trunkType, mixedType]).toEqual([
      'items',
      'places',
      'media',
      'trunk',
      'mixed',
    ]);
  });
});
