import { collectionQuerySchema, resourceQuerySchema, type RelationTarget } from '@zeroxsolutions/query';
import { findOptionsOf } from './find-options-of.js';

/** A relation as `relationsOf` answers one, its own relations given where a path walks into them. */
const target = (type: string, relations: Record<string, RelationTarget> = {}): RelationTarget => ({
  type,
  primaryKey: ['id'],
  relations,
});

const reviews = target('reviews', { author: target('authors') });
const relationships = {
  region: target('regions'),
  reviews,
  openingHours: { type: 'place_opening_hours', primaryKey: ['placeId', 'weekday'], relations: {} },
};

const permits = {
  type: 'places',
  relationships,
  fields: {
    places: ['name', 'status', 'region', 'reviews', 'openingHours', 'openNow'],
    reviews: ['body', 'author'],
    authors: ['name'],
    regions: ['name'],
    place_opening_hours: ['weekday', 'opensAt'],
  },
  facets: { places: ['openingHours'] },
  computed: { places: { openNow: { columns: ['timeZone'], relations: { openingHours: {} } } } },
  include: ['reviews', 'reviews.author'],
  sortable: ['name'],
  defaultLimit: 20,
  maxLimit: 100,
} as const;

const collection = collectionQuerySchema(permits);
const resource = resourceQuerySchema(permits);

describe('findOptionsOf a guarded collection query', () => {
  it('reads every permitted field where no fieldset was sent, linkage for a relationship, a facet under its own fieldset', () => {
    expect(findOptionsOf(collection.parse({}), permits).read).toEqual({
      columns: ['name', 'status', 'timeZone'],
      relations: {
        region: { columns: ['id'] },
        reviews: { columns: ['id'] },
        openingHours: { columns: ['weekday', 'opensAt'] },
      },
    });
  });

  it('loads the columns a fieldset names and only the relations it names, beside what a computed read needs', () => {
    expect(findOptionsOf(collection.parse({ 'fields[places]': 'name' }), permits).read).toEqual({
      columns: ['name', 'timeZone'],
      relations: { openingHours: {} },
    });
  });

  it('keeps the facet the fieldset loads under its own columns when the computed read names it too', () => {
    expect(findOptionsOf(collection.parse({ 'fields[places]': 'openingHours' }), permits).read.relations).toEqual({
      openingHours: { columns: ['weekday', 'opensAt'] },
    });
  });

  it("loads an included path under each type's fieldset and key, in place of its linkage", () => {
    const { read } = findOptionsOf(
      collection.parse({ 'fields[places]': 'reviews', include: 'reviews.author' }),
      permits,
    );
    expect(read.relations?.['reviews']).toEqual({
      columns: ['id', 'body'],
      relations: { author: { columns: ['id', 'name'] } },
    });
  });

  it('hands the filter, the order and the page window on unchanged', () => {
    const options = findOptionsOf(
      collection.parse({ sort: '-name', 'page[offset]': '40', 'page[limit]': '10' }),
      permits,
    );
    expect([options.orderBy, options.offset, options.limit, options.filter]).toEqual([
      [{ field: 'name', direction: 'desc' }],
      40,
      10,
      [],
    ]);
  });

  it('refuses permits naming no type to start from', () => {
    const untyped = { ...permits, type: undefined };
    expect(() => findOptionsOf(collectionQuerySchema(untyped).parse({}), untyped)).toThrow('`type`');
  });
});

describe('findOptionsOf a guarded read-one query', () => {
  it('answers a read alone', () => {
    expect(findOptionsOf(resource.parse({ 'fields[places]': 'name' }), permits)).toEqual({
      read: { columns: ['name', 'timeZone'], relations: { openingHours: {} } },
    });
  });
});

describe('findOptionsOf a facet holding facets of its own', () => {
  const steps = target('revision_steps', {
    texts: {
      type: 'revision_step_texts',
      primaryKey: ['stepId', 'locale'],
      relations: {},
    },
  });
  const nested = {
    type: 'revisions',
    relationships: { steps },
    fields: {
      revisions: ['note', 'steps'],
      revision_steps: ['position', 'texts'],
      revision_step_texts: ['locale', 'body'],
    },
    facets: { revisions: ['steps'], revision_steps: ['texts'] },
  } as const;

  it("loads each facet under its own type's fieldset, the facets that fieldset names included", () => {
    expect(findOptionsOf(resourceQuerySchema(nested).parse({}), nested).read).toEqual({
      columns: ['note'],
      relations: {
        steps: {
          columns: ['position'],
          relations: { texts: { columns: ['locale', 'body'] } },
        },
      },
    });
  });

  it('loads a facet without the facets its fieldset leaves out', () => {
    const query = resourceQuerySchema(nested).parse({
      'fields[revision_steps]': 'position',
    });
    expect(findOptionsOf(query, nested).read.relations).toEqual({
      steps: { columns: ['position'] },
    });
  });

  it('refuses facets that lead back to a type they left', () => {
    const revision: RelationTarget = {
      type: 'revisions',
      primaryKey: ['id'],
      get relations() {
        return { steps: looping };
      },
    };
    const looping: RelationTarget = {
      type: 'revision_steps',
      primaryKey: ['id'],
      relations: { revision },
    };
    const cyclic = {
      type: 'revisions',
      relationships: { steps: looping },
      fields: { revisions: ['steps'], revision_steps: ['revision'] },
      facets: { revisions: ['steps'], revision_steps: ['revision'] },
    } as const;
    expect(() => findOptionsOf(resourceQuerySchema(cyclic).parse({}), cyclic)).toThrow('"steps.revision"');
  });
});
