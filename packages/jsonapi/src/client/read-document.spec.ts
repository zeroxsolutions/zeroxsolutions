import { jsonApiResource } from '@zeroxsolutions/response';
import { z } from 'zod';
import { readCollection, readRelated, readResource, type ResourceOf } from './read-document.js';

const subject = { type: 'subjects', id: 'subj_1', attributes: { name: 'Maths', gradeLevels: [6] } };

describe('readResource', () => {
  it('hands back the attributes with the document id, typed off the resource', () => {
    const model = readResource({ data: subject });

    // The annotation IS the assertion - an untyped document reads `unknown` here, and `typecheck` fails.
    const name: string = model.name;
    expect(name).toBe('Maths');
    expect(model.id).toBe('subj_1');
    expect(model.type).toBe('subjects');
  });
});

describe('readCollection', () => {
  it('flattens `data` and keeps the document members under their own names', () => {
    const doc = { data: [subject], meta: { total: 7 }, links: { self: '/subjects', next: null } };

    const collection = readCollection(doc);

    expect(collection.meta).toEqual({ total: 7 });
    expect(collection.links).toEqual({ self: '/subjects', next: null });
    expect(collection.data).toHaveLength(1);
    // The annotation IS the assertion - an untyped document reads `unknown` here, and `typecheck` fails.
    const name: string = collection.data[0].name;
    expect(name).toBe('Maths');
  });

  it('leaves a member the document omitted absent rather than present-and-undefined', () => {
    const collection = readCollection({ data: [subject] });

    expect(Object.keys(collection)).toEqual(['data']);
    expect(collection.data).toEqual([{ type: 'subjects', id: 'subj_1', name: 'Maths', gradeLevels: [6] }]);
  });

  it('reads an empty collection as no rows rather than throwing', () => {
    expect(readCollection({ data: [], meta: { total: 0 } }).data).toEqual([]);
  });
});

describe('readRelated', () => {
  const classDocument = {
    data: {
      type: 'classes',
      id: 'cls_1',
      attributes: { name: 'Algebra', subjectId: 'subj_1' },
      relationships: { subject: { data: { type: 'subjects', id: 'subj_1' } } },
    },
    included: [subject],
  };

  it('hands back the model an include resolved, with its attributes', () => {
    const related = readRelated<{ id: string; type: string; name: string }>(
      readResource(classDocument),
      'subject',
      'subjects',
    );

    expect(related).toEqual({ type: 'subjects', id: 'subj_1', name: 'Maths', gradeLevels: [6] });
  });

  it('answers null for a document that declared the relationship but included nothing', () => {
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- naming `included` is what drops it */
    const { included, ...linkageOnly } = classDocument;

    expect(readRelated(readResource(linkageOnly), 'subject', 'subjects')).toBeNull();
  });

  it('answers null where the resolved model carries another type, which is a document contradicting itself', () => {
    expect(readRelated(readResource(classDocument), 'subject', 'teachers')).toBeNull();
  });

  it('answers null for a name the resource declares no relationship under', () => {
    expect(readRelated(readResource(classDocument), 'teacher', 'teachers')).toBeNull();
  });
});

describe('the meta a resource declares for each of its objects', () => {
  const versioned = jsonApiResource('games', z.object({ title: z.string() }), {
    meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row['version'] as number }) },
  });
  const plain = jsonApiResource('games', z.object({ title: z.string() }));
  const game = { type: 'games', id: 'g1', attributes: { title: 'A' }, meta: { version: 3 } };

  it('keeps each item meta on the model it reads', () => {
    const read = readCollection(versioned.collectionDocument.parse({ data: [game] }));
    expect(read.data[0].meta).toEqual({ version: 3 });
    expectTypeOf(read.data[0].meta).toEqualTypeOf<{ version: number }>();
  });

  it('keeps a single resource meta', () => {
    const read = readResource(versioned.document.parse({ data: game }));
    expect(read.meta).toEqual({ version: 3 });
    expectTypeOf(read.meta).toEqualTypeOf<{ version: number }>();
  });

  it('adds no meta member to the type of a resource that declares none', () => {
    expectTypeOf<ResourceOf<typeof plain.document._output>>().not.toHaveProperty('meta');
  });
});
