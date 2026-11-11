import { z } from 'zod';
import type { CollectionDocument, ResourceDocument } from './document.js';
import { toMany, toOne } from './relationship.js';
import { jsonApiResource, type JsonApiResource } from './resource.js';

const orgs = jsonApiResource('orgs', z.object({ name: z.string() }));
const students = jsonApiResource('students', z.object({ displayName: z.string(), gradeLevel: z.number() }), {
  relationships: {
    org: toOne(
      () => orgs,
      (row) => ({ id: row.orgId, name: 'Acme', billingRef: 'secret' }),
    ),
  },
});

const row = { id: 'stu_1', displayName: 'Tú', gradeLevel: 5, orgId: 'org_1', passwordHash: 'secret' };

/**
 * The document as a client receives it. ts-japi hands back `Resource` and `Relationship` INSTANCES, so a
 * structural assertion has to go through the encoding the response body puts them through.
 */
const wire = (doc: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;

describe('the document a resource emits is the document it declares', () => {
  it('serializes a row into its own single-resource schema', async () => {
    const doc = await students.serialize(row);
    expect(students.document.safeParse(doc).success).toBe(true);
    expect(doc.jsonapi).toEqual({ version: '1.1' });
  });

  it('serializes rows into its own collection schema, with pagination links and meta', async () => {
    const doc = await students.serializeMany([row], {
      links: { self: '/students', next: '/students?page[offset]=20&page[limit]=20', prev: null },
      meta: { total: 1 },
    });
    expect(students.collectionDocument.safeParse(doc).success).toBe(true);
    expect(doc.data.length).toBe(1);
    expect(doc.meta).toEqual({ total: 1 });
  });

  it('emits only the attributes the schema declares, whatever else the row carries', async () => {
    const doc = await students.serialize(row);
    expect(doc.data.attributes).toEqual({ displayName: 'Tú', gradeLevel: 5 });
  });

  it('carries the declared attribute type into the document, which is what a client infers a row from', async () => {
    const doc = await students.serializeMany([row]);
    // The annotation IS the assertion - an untyped document reads `unknown` here, and `typecheck` fails.
    const displayName: string = doc.data[0].attributes.displayName;
    expect(displayName).toBe('Tú');
  });
});

describe('one requested shape reaches the whole document', () => {
  it('narrows an included resource by the fieldset asked for ITS type', async () => {
    // The relator holds its own serializer, so a fieldset reaches `included` only when the related type's
    // serializer was built from the same request - which is what the descriptor does rather than the caller.
    const doc = await students.serialize(row, {
      fields: { students: ['org'], orgs: ['name'] },
      include: ['org'],
    });
    expect(wire(doc).included).toEqual([
      { type: 'orgs', id: 'org_1', attributes: { name: 'Acme' }, relationships: {} },
    ]);
  });

  it('leaves `included` absent when the request asked for no include', async () => {
    const doc = await students.serialize(row);
    expect(doc.included).toBeUndefined();
  });
});

describe('the serializers a resource keeps', () => {
  it('serves two requests asking for the same shape from one serializer', () => {
    // A route parses a new query object on every request, so a cache keyed by that object's identity
    // would keep one serializer per request for the life of the process.
    expect(students.serializerFor({ fields: { orgs: ['name'] }, include: ['org'] })).toBe(
      students.serializerFor({ fields: { orgs: ['name'] }, include: ['org'] }),
    );
  });

  it('stops keeping serializers past a bound on the shapes asked for, and still serializes', async () => {
    // Each shape is a different fieldset, as a caller spelling its own query can send without end.
    const tags = jsonApiResource('tags', z.object({ label: z.string() }));
    const shape = (n: number): { fields: Record<string, string[]> } => ({ fields: { tags: ['label', `x${n}`] } });
    let kept = 0;
    while (kept < 1000 && tags.serializerFor(shape(kept)) === tags.serializerFor(shape(kept))) kept += 1;

    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(1000);
    expect(wire(await tags.serialize({ id: 't1', label: 'hiking' }, shape(kept))).data).toEqual({
      type: 'tags',
      id: 't1',
      attributes: { label: 'hiking' },
      relationships: {},
    });
  });
});

describe('a row id that is not a string', () => {
  it('throws naming the resource type, rather than publishing a numeric id', async () => {
    await expect(orgs.serialize({ id: 7, name: 'A' } as never)).rejects.toThrow(TypeError);
    await expect(orgs.serialize({ id: 7, name: 'A' } as never)).rejects.toThrow('orgs');
  });

  it('throws on an embedded related row whose id is not a string', async () => {
    const withOrg = jsonApiResource('members', z.object({}), {
      relationships: {
        org: toOne(
          () => orgs,
          () => ({ id: 1, name: 'A' }),
        ),
      },
    });
    await expect(withOrg.serialize({ id: 'm1' })).rejects.toThrow(TypeError);
  });
});

describe('two resources naming each other', () => {
  // One side of the pair carries an explicit type: tsc infers neither from the other (TS7022).
  const classAttributes = z.object({ name: z.string() });
  const classes: JsonApiResource<typeof classAttributes> = jsonApiResource('classes', classAttributes, {
    relationships: {
      subject: toOne(
        () => subjects,
        (r) => r.subject,
      ),
    },
  });
  const subjects = jsonApiResource('subjects', z.object({ title: z.string() }), {
    relationships: {
      classes: toMany(
        () => classes,
        (r) => r.classes,
      ),
    },
  });

  it('serializes through the cycle without recursing forever', async () => {
    const doc = await classes.serialize(
      { id: 'c1', name: 'Algebra', subject: { id: 's1', title: 'Math', classes: [] } },
      { include: ['subject'] },
    );
    expect(wire(doc).included).toEqual([
      {
        type: 'subjects',
        id: 's1',
        attributes: { title: 'Math' },
        relationships: { classes: { data: [] } },
      },
    ]);
    expect(classes.document.safeParse(doc).success).toBe(true);
  });
});

describe('a declaration the standard does not allow', () => {
  const orgsRef = (): typeof orgs => orgs;

  // A name built from a runtime variable types as a wide index signature, which the field-namespace guard
  // (rightly) cannot prove safe at compile time; `as never` reaches the runtime check these cases exercise.
  it.each(['type', 'id'])('throws on an attribute named %p', (name) => {
    expect(() => jsonApiResource('things', z.object({ [name]: z.string() }) as never)).toThrow(name);
  });

  it('throws on a relationship named id', () => {
    expect(() =>
      jsonApiResource('things', z.object({}) as never, { relationships: { id: toOne(orgsRef, () => null) } }),
    ).toThrow('id');
  });

  it('throws on an attribute and a relationship sharing a name', () => {
    expect(() =>
      jsonApiResource('things', z.object({ org: z.string() }) as never, {
        relationships: { org: toOne(orgsRef, () => null) },
      }),
    ).toThrow('org');
  });

  it.each(['a.b', '-a', 'a-', '', 'a/b'])('throws on the member name %p at any depth', (name) => {
    expect(() => jsonApiResource('things', z.object({ outer: z.object({ [name]: z.string() }) }))).toThrow(
      `"${name}" is not a legal JSON:API member name on "things".`,
    );
  });

  it('throws on a nested member name behind a transform', () => {
    expect(() =>
      jsonApiResource('things', z.object({ outer: z.object({ 'a.b': z.string() }).transform((x) => x) })),
    ).toThrow('"a.b" is not a legal JSON:API member name on "things".');
  });

  it('throws on a type that is not a member name', () => {
    expect(() => jsonApiResource('bad.type', z.object({}))).toThrow('bad.type');
  });

  it.each([
    ['orgId', 'one'],
    ['org_id', 'one'],
    ['orgIds', 'many'],
    ['org_ids', 'many'],
  ] as const)('throws on the foreign-key attribute %p beside its relationship', (attribute, cardinality) => {
    const relationship = cardinality === 'one' ? toOne(orgsRef, () => null) : toMany(orgsRef, () => []);
    expect(() =>
      jsonApiResource('things', z.object({ [attribute]: z.string() }) as never, {
        relationships: { org: relationship },
      }),
    ).toThrow(attribute);
  });

  it('accepts a space, a hyphen and an underscore inside a name', () => {
    expect(() =>
      jsonApiResource('things', z.object({ 'a b': z.string(), 'a-b': z.string(), a_b: z.string() })),
    ).not.toThrow();
  });
});

describe('the meta a resource declares for each of its objects', () => {
  const versioned = jsonApiResource('games', z.object({ title: z.string() }), {
    meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row['version'] as number }) },
  });

  it('puts each row meta on its resource object and never in attributes', async () => {
    const doc = await versioned.serializeMany([
      { id: 'g1', title: 'A', version: 3 },
      { id: 'g2', title: 'B', version: 7 },
    ]);
    expect(doc.data.map((item) => item.meta)).toEqual([{ version: 3 }, { version: 7 }]);
    expect(doc.data[0]?.attributes).toEqual({ title: 'A' });
    expect(versioned.collectionDocument.safeParse(doc).success).toBe(true);
    expectTypeOf(doc.data[0].meta).toEqualTypeOf<{ version: number }>();
  });

  it('keeps the meta under a sparse fieldset', async () => {
    const doc = await versioned.serialize({ id: 'g1', title: 'A', version: 3 }, { fields: { games: [] } });
    expect(doc.data.meta).toEqual({ version: 3 });
  });

  it('answers a document that is still a document of its attributes, wherever one is asked for', async () => {
    // The annotations ARE the assertion: a declared meta that narrowed the document out of these fails `typecheck`.
    const one: ResourceDocument<{ title: string }> = await versioned.serialize({ id: 'g1', title: 'A', version: 3 });
    const many: CollectionDocument<{ title: string }> = await versioned.serializeMany([]);
    expect([one.data.id, many.data]).toEqual(['g1', []]);
  });

  describe('in a compound document', () => {
    const authors = jsonApiResource('authors', z.object({ name: z.string() }));
    const reviews = jsonApiResource('reviews', z.object({ body: z.string() }), {
      relationships: {
        game: toOne(
          () => versioned,
          (row) => row.gameId,
          { load: () => Promise.resolve([{ id: 'g1', title: 'A', version: 3 }]) },
        ),
        author: toOne(
          () => authors,
          (row) => row.authorId,
          { load: () => Promise.resolve([{ id: 'a1', name: 'Lan' }]) },
        ),
      },
    });
    const review = { id: 'r1', body: 'Fun', gameId: 'g1', authorId: 'a1' };

    it('puts the meta on an included resource of a type that declares one, and none on one that does not', async () => {
      const doc = await reviews.serialize(review, { include: ['game', 'author'] });
      expect(doc.included?.find((r) => r.type === 'games')?.meta).toEqual({ version: 3 });
      expect(wire(doc.included?.find((r) => r.type === 'authors'))).not.toHaveProperty('meta');
    });

    it('puts no meta on the linkage pointing at a resource that declares one', async () => {
      // The linkage is built from whatever the relationship reads, which is only an id where nothing was included.
      const doc = await reviews.serialize(review);
      expect(wire(doc).data).toMatchObject({ relationships: { game: { data: { type: 'games', id: 'g1' } } } });
      expect(wire(doc.data.relationships?.game?.data)).not.toHaveProperty('meta');
    });
  });

  it('emits no meta member on a resource that declares none', async () => {
    const plain = jsonApiResource('games', z.object({ title: z.string() }));
    const doc = await plain.serialize({ id: 'g1', title: 'A', version: 3 });
    expect(wire(doc).data).not.toHaveProperty('meta');
  });

  it('refuses a document whose meta does not match the declared schema', () => {
    expect(
      versioned.document.safeParse({
        data: { type: 'games', id: 'g1', attributes: { title: 'A' }, meta: { version: 'x' } },
      }).success,
    ).toBe(false);
  });

  it('refuses a document whose resource object carries no declared meta', () => {
    expect(
      versioned.document.safeParse({ data: { type: 'games', id: 'g1', attributes: { title: 'A' } } }).success,
    ).toBe(false);
  });
});
