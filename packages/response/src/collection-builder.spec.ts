import { collectionLinks } from '@zeroxsolutions/query';
import { z } from 'zod';
import {
  CollectionBuildError,
  jsonApiResource,
  JSON_API_MEDIA_TYPE,
  listResponse,
  pagedCollectionMetaSchema,
  RowEncodingError,
  toMany,
  toOne,
  type Row,
} from './index.js';

/** A TypeID-shaped codec: the domain holds the uuid, the wire carries it behind its type's prefix. */
const typeId = (prefix: string): z.ZodCodec<z.ZodString, z.ZodUUID> =>
  z.codec(z.string().regex(new RegExp(`^${prefix}_[0-9a-f-]{36}$`)), z.uuid(), {
    decode: (wire) => wire.slice(prefix.length + 1),
    encode: (uuid) => `${prefix}_${uuid}`,
  });

/** An attribute the domain holds as a Date and the wire carries as ISO text. */
const instant = z.codec(z.iso.datetime(), z.date(), {
  decode: (text) => new Date(text),
  encode: (date) => date.toISOString(),
});

const PLACE = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const OTHER_PLACE = '6f9619ff-8b86-4011-b42d-00c04fc964ff';
const REGION = '9b2e8d1a-5c3f-4e7b-8a6d-1f0e2c3b4a59';
const TAG = 'c56a4180-65aa-42ec-a945-5fd21dec0538';

const regionRow = z.object({ id: typeId('reg'), name: z.string() });
const regions = jsonApiResource('regions', regionRow.omit({ id: true }), {
  id: regionRow.shape.id.in,
  row: regionRow,
});

const tagRow = z.object({ id: typeId('tag'), label: z.string() });
const tags = jsonApiResource('tags', tagRow.omit({ id: true }), { id: tagRow.shape.id.in, row: tagRow });

/** What a place document's loaders are given, recording the ids each call asked for. */
interface TagContext {
  readonly tags: (ids: readonly string[]) => Promise<readonly Row[]>;
  readonly calls: string[][];
}

function tagContext(answer: (ids: readonly string[]) => readonly Row[]): TagContext {
  const calls: string[][] = [];
  return {
    calls,
    tags: (ids) => {
      calls.push([...ids]);
      return Promise.resolve(answer(ids));
    },
  };
}

/** Tags as the domain holds them: a uuid id, which is all this loader takes, as a domain read does. */
const domainTags = (ids: readonly string[]): readonly Row[] =>
  ids.map((id) => ({ id: z.uuid().parse(id), label: 'heritage' }));

const placeRow = z.object({
  id: typeId('plc'),
  name: z.string(),
  openedAt: instant,
  region: regionRow.nullable().optional(),
  tagIds: z.array(typeId('tag')).optional(),
});

const places = jsonApiResource('places', placeRow.omit({ id: true, region: true, tagIds: true }), {
  id: placeRow.shape.id.in,
  row: placeRow,
  relationships: {
    region: toOne(
      () => regions,
      (row) => row['region'],
    ),
    tags: toMany(
      () => tags,
      (row) => row['tagIds'],
      { load: (ids, context: TagContext) => context.tags(ids) },
    ),
  },
});

const HOI_AN = {
  id: PLACE,
  name: 'Hoi An',
  openedAt: new Date('2026-01-02T03:04:05.000Z'),
  region: { id: REGION, name: 'Central' },
  tagIds: [TAG],
};
const SA_PA = { id: OTHER_PLACE, name: 'Sa Pa', openedAt: new Date('2026-02-03T04:05:06.000Z'), region: null };
const ROWS = [HOI_AN, SA_PA];

/** The rows as a route encodes them by hand today. */
const encoded = (rows: readonly z.output<typeof placeRow>[]): Row[] => rows.map((row) => z.encode(placeRow, row));

const QUERY = { offset: 20, limit: 20, include: ['region'] };
const RECEIVED = { 'page[offset]': '20', 'page[limit]': '20', include: 'region' };
const PATH = '/v1/places';
const TOTAL = 65;

/** The document as a client receives it, past the encoding the response body puts ts-japi's instances through. */
const wire = (doc: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;

describe('a GET read', () => {
  it('answers the document serializeMany answers for the same rows, links and counted meta', async () => {
    const built = await places
      .collection(ROWS, QUERY)
      .paged(TOTAL)
      .linked(PATH, RECEIVED)
      .serialize(tagContext(domainTags));
    const today = await places.serializeMany(
      encoded(ROWS),
      { links: collectionLinks(PATH, RECEIVED, { offset: 20, limit: 20 }, TOTAL), meta: { total: TOTAL } },
      QUERY,
      tagContext(domainTags),
    );

    expect(wire(built)).toEqual(wire(today));
  });

  it('answers the same document whatever order paged, linked and meta are called in', async () => {
    const context = tagContext(domainTags);
    const documents = await Promise.all([
      places.collection(ROWS, QUERY).paged(TOTAL).linked(PATH, RECEIVED).meta({ took: 3 }).serialize(context),
      places.collection(ROWS, QUERY).linked(PATH, RECEIVED).paged(TOTAL).meta({ took: 3 }).serialize(context),
      places.collection(ROWS, QUERY).meta({ took: 3 }).linked(PATH, RECEIVED).paged(TOTAL).serialize(context),
    ]);

    expect(wire(documents[1])).toEqual(wire(documents[0]));
    expect(wire(documents[2])).toEqual(wire(documents[0]));
  });

  it('pages by the window of the guarded query, its clamped limit included', async () => {
    const received = { 'page[limit]': '500' };
    const doc = await places
      .collection(ROWS, { offset: 0, limit: 100 })
      .paged(250)
      .linked(PATH, received)
      .serialize(tagContext(domainTags));

    expect(doc.links).toEqual(collectionLinks(PATH, received, { offset: 0, limit: 100 }, 250));
    expect(doc.links.next).toContain('page%5Boffset%5D=100');
  });
});

describe('a read whose criteria came in the request body', () => {
  // The guarded query of a QUERY request: its filter names a person's email, which no URL may carry.
  const bodyQuery = {
    offset: 20,
    limit: 20,
    filter: [{ field: 'email', operator: 'equals', value: 'a@example.com' }],
  };

  it('writes no links, and carries the total and the window served in meta', async () => {
    const doc = await places.collection(ROWS, bodyQuery).paged(TOTAL).serialize(tagContext(domainTags));

    expect(wire(doc)).not.toHaveProperty('links');
    expect(doc.meta).toEqual({ total: TOTAL, page: { offset: 20, limit: 20 } });
    expect(pagedCollectionMetaSchema.safeParse(doc.meta).success).toBe(true);
    expect(JSON.stringify(doc)).not.toContain('a@example.com');
  });

  it('adds the route meta members beside the page, each call adding more', async () => {
    const doc = await places
      .collection(ROWS, bodyQuery)
      .paged(TOTAL)
      .meta({ facets: { kind: 3 } })
      .meta({ took: 12 })
      .serialize(tagContext(domainTags));

    expect(doc.meta).toEqual({ total: TOTAL, page: { offset: 20, limit: 20 }, facets: { kind: 3 }, took: 12 });
  });
});

describe('a collection that is not paged', () => {
  it('answers what serializeMany answers with no links and no meta', async () => {
    const built = await places.collection(ROWS, QUERY).serialize(tagContext(domainTags));
    const today = await places.serializeMany(encoded(ROWS), undefined, QUERY, tagContext(domainTags));

    expect(wire(built)).toEqual(wire(today));
    expect(wire(built)).not.toHaveProperty('meta');
  });

  it('carries the route meta alone where meta is added', async () => {
    const doc = await places.collection(ROWS).meta({ took: 1 }).serialize(tagContext(domainTags));
    expect(doc.meta).toEqual({ took: 1 });
  });
});

describe('a resource that declares no row codec', () => {
  const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
  const wireRows = [{ id: 'org_1', name: 'Acme' }];

  it('takes wire rows and answers what serializeMany answers', async () => {
    const built = await orgs.collection(wireRows, { offset: 0, limit: 20 }).paged(1).linked('/v1/orgs', {}).serialize();
    const today = await orgs.serializeMany(wireRows, {
      links: collectionLinks('/v1/orgs', {}, { offset: 0, limit: 20 }, 1),
      meta: { total: 1 },
    });

    expect(wire(built)).toEqual(wire(today));
  });
});

describe('each step answers a new builder', () => {
  it('leaves the builder it was called on as it was', async () => {
    const context = tagContext(domainTags);
    const base = places.collection(ROWS, QUERY);
    const paged = base.paged(TOTAL);
    const linked = paged.linked(PATH, RECEIVED);
    const annotated = linked.meta({ took: 3 });

    expect(new Set([base, paged, linked, annotated]).size).toBe(4);
    expect(wire(await base.serialize(context))).not.toHaveProperty('meta');
    expect(wire(await paged.serialize(context))).not.toHaveProperty('links');
    expect((await linked.serialize(context)).meta).toEqual({ total: TOTAL });
    expect((await annotated.serialize(context)).meta).toEqual({ total: TOTAL, took: 3 });
  });
});

describe('serialize checks what the builder was given', () => {
  const included = { offset: 0, limit: 20, include: ['tags'] };

  it('refuses links without a total, before any loader runs', async () => {
    const context = tagContext(domainTags);
    await expect(places.collection(ROWS, included).linked(PATH, {}).serialize(context)).rejects.toThrow(
      new CollectionBuildError('linked() needs paged(total): a last link cannot be written without the total'),
    );
    expect(context.calls).toEqual([]);
  });

  it('refuses paging a query that carries no window', async () => {
    await expect(places.collection(ROWS, { include: [] }).paged(1).serialize(tagContext(domainTags))).rejects.toThrow(
      new CollectionBuildError("paged() needs the guarded query's offset and limit; collection() was handed none"),
    );
  });

  it.each([-1, 1.5, Number.NaN, 2 ** 53])('refuses a total of %s', async (total) => {
    await expect(places.collection(ROWS, QUERY).paged(total).serialize(tagContext(domainTags))).rejects.toThrow(
      new CollectionBuildError(`paged() takes a non-negative integer total; got ${total}`),
    );
  });

  it('refuses a meta member paged writes itself', async () => {
    await expect(
      places.collection(ROWS, QUERY).paged(TOTAL).meta({ total: 1 }).serialize(tagContext(domainTags)),
    ).rejects.toThrow(new CollectionBuildError('meta() cannot set "total"; paged() writes it'));
    await expect(
      places.collection(ROWS, QUERY).paged(TOTAL).meta({ page: 1 }).serialize(tagContext(domainTags)),
    ).rejects.toThrow(new CollectionBuildError('meta() cannot set "page"; paged() writes it'));
  });

  it('lets a linked page name a meta member page, since it writes none', async () => {
    const doc = await places
      .collection(ROWS, QUERY)
      .paged(TOTAL)
      .linked(PATH, RECEIVED)
      .meta({ page: 'kept' })
      .serialize(tagContext(domainTags));
    expect(doc.meta).toEqual({ total: TOTAL, page: 'kept' });
  });

  it('takes the later total when paged is called again, as a builder step set twice does', async () => {
    const context = tagContext(domainTags);
    const again = await places.collection(ROWS, QUERY).paged(1).paged(TOTAL).linked(PATH, RECEIVED).serialize(context);
    const once = await places.collection(ROWS, QUERY).paged(TOTAL).linked(PATH, RECEIVED).serialize(context);

    expect(wire(again)).toEqual(wire(once));
  });

  it('takes the later request when linked is called again', async () => {
    const context = tagContext(domainTags);
    const again = await places
      .collection(ROWS, QUERY)
      .paged(TOTAL)
      .linked('/other', {})
      .linked(PATH, RECEIVED)
      .serialize(context);
    const once = await places.collection(ROWS, QUERY).paged(TOTAL).linked(PATH, RECEIVED).serialize(context);

    expect(wire(again)).toEqual(wire(once));
  });

  it('takes the later value of a meta member set twice', async () => {
    const doc = await places
      .collection(ROWS, QUERY)
      .meta({ took: 1 })
      .meta({ took: 2 })
      .serialize(tagContext(domainTags));
    expect(doc.meta).toEqual({ took: 2 });
  });

  it('checks the final state, so a bad total set first and replaced is no refusal', async () => {
    const doc = await places.collection(ROWS, QUERY).paged(-1).paged(TOTAL).serialize(tagContext(domainTags));
    expect(doc.meta).toEqual({ total: TOTAL, page: { offset: 20, limit: 20 } });
  });

  it('refuses a row whose encoded id the resource id schema refuses', async () => {
    const strayRow = z.object({ id: typeId('xyz'), name: z.string() });
    const strays = jsonApiResource('strays', strayRow.omit({ id: true }), {
      id: z.string().regex(/^plc_/),
      row: strayRow,
    });

    await expect(strays.collection([{ id: PLACE, name: 'Hoi An' }]).serialize()).rejects.toThrow(
      new CollectionBuildError(`a "strays" row encodes to id "xyz_${PLACE}", which its id schema refuses`),
    );
  });
});

describe('a loader of a resource that declares a row codec', () => {
  const included = { include: ['tags'] };

  it('is handed domain ids and answers domain rows, which included carries encoded', async () => {
    const context = tagContext(domainTags);
    const doc = wire(await places.collection([HOI_AN], included).serialize(context));

    expect(context.calls).toEqual([[TAG]]);
    expect(doc['included']).toEqual([
      { type: 'tags', id: `tag_${TAG}`, attributes: { label: 'heritage' }, relationships: {} },
    ]);
  });

  it('encodes the rows it answers on serializeMany and serialize too', async () => {
    const many = wire(await places.serializeMany(encoded([HOI_AN]), undefined, included, tagContext(domainTags)));
    const one = wire(await places.serialize(z.encode(placeRow, HOI_AN), included, tagContext(domainTags)));

    expect((many['included'] as { id: string }[])[0]?.id).toBe(`tag_${TAG}`);
    expect((one['included'] as { id: string }[])[0]?.id).toBe(`tag_${TAG}`);
  });

  it('refuses a loader that answers wire rows, naming the type', async () => {
    const wireTags = (ids: readonly string[]): readonly Row[] =>
      ids.map((id) => ({ id: `tag_${id}`, label: 'heritage' }));

    await expect(places.collection([HOI_AN], included).serialize(tagContext(wireTags))).rejects.toThrow(
      new RowEncodingError(
        'the "tags" loader answered a row its row codec cannot encode; a loader of a resource declaring row answers domain rows',
      ),
    );
  });
});

describe('a loader of a resource that declares no row codec', () => {
  const labels = jsonApiResource('labels', z.object({ text: z.string() }));
  const notes = jsonApiResource('notes', z.object({ body: z.string() }), {
    relationships: {
      labels: toMany(
        () => labels,
        (row) => row['labelIds'],
        { load: (ids, context: TagContext) => context.tags(ids) },
      ),
    },
  });

  it('is handed the wire ids and answers wire rows, as today', async () => {
    const context = tagContext((ids) => ids.map((id) => ({ id, text: 'kept' })));
    const doc = wire(
      await notes
        .collection([{ id: 'note_1', body: 'x', labelIds: ['lbl_1'] }], { include: ['labels'] })
        .serialize(context),
    );

    expect(context.calls).toEqual([['lbl_1']]);
    expect(doc['included']).toEqual([{ type: 'labels', id: 'lbl_1', attributes: { text: 'kept' }, relationships: {} }]);
  });
});

describe('a row encoded through the row codec is a JSON:API resource', () => {
  const leaked = { ...HOI_AN, secret: 'not published' };
  const declared = listResponse('Places', places, { meta: pagedCollectionMetaSchema });

  async function document(): Promise<Record<string, unknown>> {
    return wire(
      await places
        .collection([leaked, SA_PA], { offset: 0, limit: 20, include: ['region', 'tags'] })
        .paged(2)
        .serialize(tagContext(domainTags)),
    );
  }

  it('parses under the resource collection document and the declared list response', async () => {
    const doc = await document();

    expect(places.collectionDocument.safeParse(doc).error).toBeUndefined();
    expect(declared.content[JSON_API_MEDIA_TYPE].schema.safeParse(doc).error).toBeUndefined();
  });

  it('carries each id in the wire spelling its id schema reads, under the declared type', async () => {
    const data = (await document())['data'] as { type: string; id: string }[];

    expect(data.map(({ type, id }) => [type, id])).toEqual([
      ['places', `plc_${PLACE}`],
      ['places', `plc_${OTHER_PLACE}`],
    ]);
    for (const { id } of data) expect(places.id.safeParse(id).success).toBe(true);
  });

  it('publishes the declared attributes alone, a codec attribute in its wire form', async () => {
    const doc = await document();
    const [first] = doc['data'] as { attributes: Record<string, unknown> }[];

    expect(first?.attributes).toEqual({ name: 'Hoi An', openedAt: '2026-01-02T03:04:05.000Z' });
    for (const name of Object.keys(first?.attributes ?? {}))
      expect(Object.keys(places.attributes.shape)).toContain(name);
    expect(JSON.stringify(doc)).not.toContain('not published');
  });

  it('links each relationship by the related type and its wire id', async () => {
    const [first, second] = (await document())['data'] as { relationships: Record<string, { data: unknown }> }[];

    expect(first?.relationships['region']?.data).toEqual({ type: 'regions', id: `reg_${REGION}` });
    expect(first?.relationships['tags']?.data).toEqual([{ type: 'tags', id: `tag_${TAG}` }]);
    expect(second?.relationships['region']?.data).toBeNull();
    expect(regions.id.safeParse(`reg_${REGION}`).success).toBe(true);
    expect(tags.id.safeParse(`tag_${TAG}`).success).toBe(true);
  });

  it('includes each related row once, valid under its own resource object', async () => {
    const included = (await document())['included'] as { type: string; id: string }[];

    expect(included.map(({ type, id }) => [type, id])).toEqual([
      ['regions', `reg_${REGION}`],
      ['tags', `tag_${TAG}`],
    ]);
    for (const object of included) {
      const related = object.type === 'regions' ? regions : tags;
      expect(related.resourceObject.safeParse(object).error).toBeUndefined();
    }
  });

  it('takes a codec whose wire side is the object, as a row mapped from another service is', async () => {
    const wireNote = z.object({ id: typeId('nte'), body: z.string() });
    const fromService = z.codec(wireNote, z.object({ id: z.uuid(), text: z.string() }), {
      decode: ({ body, ...note }) => ({ ...note, text: body }),
      encode: ({ text, ...note }) => ({ ...note, body: text }),
    });
    const notes = jsonApiResource('notes', wireNote.omit({ id: true }), { id: wireNote.shape.id.in, row: fromService });

    const doc = wire(await notes.collection([{ id: PLACE, text: 'hello' }]).serialize());
    expect(doc['data']).toEqual([
      { type: 'notes', id: `nte_${PLACE}`, attributes: { body: 'hello' }, relationships: {} },
    ]);
  });

  it('refuses at declaration a row codec missing the id or an attribute, or holding no object', () => {
    const attributes = z.object({ name: z.string() });

    // Cast: the type already refuses a codec with no id, and this is the runtime check behind it.
    expect(() => jsonApiResource('places', attributes, { row: z.object({ name: z.string() }) as never })).toThrow(
      'The row codec of "places" declares no "id".',
    );
    expect(() => jsonApiResource('places', attributes, { row: z.object({ id: z.string() }) })).toThrow(
      'The row codec of "places" declares no "name", an attribute of the resource.',
    );
    expect(() => jsonApiResource('places', attributes, { row: z.string() as never })).toThrow(
      'The row codec of "places" is no object schema, nor a codec whose wire side is one.',
    );
  });
});
