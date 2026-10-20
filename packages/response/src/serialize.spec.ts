import { Relator } from 'ts-japi';
import { z } from 'zod';
import { toOne } from './relationship.js';
import { jsonApiResource, type JsonApiResource } from './resource.js';
import { createSerializer, serializeResource } from './serialize.js';

/** What the document actually carried, which is the only thing a client sees. */
const attributesOf = (doc: Record<string, unknown>): unknown => (doc.data as { attributes: unknown }).attributes;
const relationshipsOf = (doc: Record<string, unknown>): Record<string, unknown> | undefined =>
  (doc.data as { relationships?: Record<string, unknown> }).relationships;

const row = { id: 'stu_1', displayName: 'Tú', gradeLevel: 5, orgId: 'o1' };
const projection = { displayName: 1, gradeLevel: 1 } as const;
const orgRelator = new Relator<Record<string, unknown>>(
  async (student) => ({ id: student.orgId as string, name: 'Acme' }),
  createSerializer('orgs'),
  { relatedName: 'org' },
);

describe('sparse fieldsets restrict the document', () => {
  it('emits only the fields the request asked for', async () => {
    const doc = await serializeResource(
      createSerializer('students', { projection }, { fields: { students: ['displayName'] } }),
      row,
    );
    expect(attributesOf(doc)).toEqual({ displayName: 'Tú' });
  });

  it('emits no attributes for an empty fieldset, which is a request for none', async () => {
    const doc = await serializeResource(
      createSerializer('students', { projection }, { fields: { students: [] } }),
      row,
    );
    expect(attributesOf(doc)).toEqual({});
  });

  it('publishes nothing for an empty projection, which a fieldset cannot widen', async () => {
    const doc = await serializeResource(
      createSerializer('students', { projection: {} }, { fields: { students: ['displayName'] } }),
      row,
    );
    expect(attributesOf(doc)).toEqual({});
  });

  it('leaves a type the request did not mention unrestricted', async () => {
    const doc = await serializeResource(
      createSerializer('students', { projection }, { fields: { orders: ['total'] } }),
      row,
    );
    expect(attributesOf(doc)).toEqual({ displayName: 'Tú', gradeLevel: 5 });
  });

  it('never widens: a requested field the serializer does not publish stays out', async () => {
    // The query guard refuses an undeclared field upstream, so this is the second lock, not the first.
    const doc = await serializeResource(
      createSerializer(
        'students',
        { projection },
        {
          fields: { students: ['displayName', 'orgId'] },
        },
      ),
      row,
    );
    expect(attributesOf(doc)).toEqual({ displayName: 'Tú' });
  });

  it('drops a relationship the fieldset excludes, because fields covers those too', async () => {
    // The standard: "A resource object's attributes and its relationships are collectively called
    // its fields." So a fieldset naming only an attribute excludes every relationship.
    const doc = await serializeResource(
      createSerializer(
        'students',
        { projection, relators: { org: orgRelator } },
        {
          fields: { students: ['displayName'] },
        },
      ),
      row,
    );
    expect(relationshipsOf(doc)?.org).toBeUndefined();
  });

  it('keeps a relationship the fieldset names', async () => {
    const doc = await serializeResource(
      createSerializer(
        'students',
        { projection, relators: { org: orgRelator } },
        {
          fields: { students: ['org'] },
        },
      ),
      row,
    );
    expect(relationshipsOf(doc)?.org).toBeDefined();
  });
});

describe('a declared include produces a compound document', () => {
  it('carries the related resource under `included`', async () => {
    const doc = await serializeResource(
      createSerializer(
        'students',
        { projection, relators: { org: orgRelator } },
        {
          include: ['org'],
        },
      ),
      row,
    );
    expect(doc.included).toEqual([{ type: 'orgs', id: 'o1', attributes: { name: 'Acme' } }]);
  });

  it('carries `included` as an empty array when the relationship holds nothing', async () => {
    // The standard is explicit that the key is present either way: "the response MUST be a compound
    // document with an `included` key - even if that `included` key holds an empty array". An absent
    // one passes a careless check, which is why this is its own assertion.
    const emptyRelator = new Relator<Record<string, unknown>>(async () => null, createSerializer('orgs'), {
      relatedName: 'org',
    });
    const doc = await serializeResource(
      createSerializer(
        'students',
        { projection, relators: { org: emptyRelator } },
        {
          include: ['org'],
        },
      ),
      row,
    );
    expect(doc.included).toEqual([]);
  });

  it('restricts an included resource to the fieldset asked for ITS type', async () => {
    // The relator holds its own serializer, so the fieldset reaches `included` only by being passed here too.
    const query = { fields: { students: ['org'], orgs: ['name'] }, include: ['org'] };
    const scopedRelator = new Relator<Record<string, unknown>>(
      async () => ({ id: 'o1', name: 'Acme', billingRef: 'secret' }),
      createSerializer('orgs', { projection: { name: 1, billingRef: 1 } }, query),
      { relatedName: 'org' },
    );
    const doc = await serializeResource(
      createSerializer('students', { projection, relators: { org: scopedRelator } }, query),
      row,
    );
    expect(doc.included).toEqual([{ type: 'orgs', id: 'o1', attributes: { name: 'Acme' } }]);
  });

  it('includes nothing when the request asked for nothing', async () => {
    const doc = await serializeResource(
      createSerializer('students', { projection, relators: { org: orgRelator } }, {}),
      row,
    );
    expect(doc.included).toBeUndefined();
  });

  it('drops from included a resource that is already primary data', async () => {
    // Self-referential, so tsc cannot infer `people`'s own type from an initializer that names it (TS7022).
    const peopleAttributes = z.object({ name: z.string() });
    const people: JsonApiResource<typeof peopleAttributes> = jsonApiResource('people', peopleAttributes, {
      relationships: {
        friend: toOne(
          () => people,
          (row) => row.friend,
        ),
      },
    });
    const doc = await people.serializeMany(
      [
        { id: 'p1', name: 'A', friend: { id: 'p2', name: 'B' } },
        { id: 'p2', name: 'B', friend: { id: 'p1', name: 'A' } },
      ],
      undefined,
      { include: ['friend'] },
    );
    expect(JSON.parse(JSON.stringify(doc)).included ?? []).toEqual([]);
  });
});
