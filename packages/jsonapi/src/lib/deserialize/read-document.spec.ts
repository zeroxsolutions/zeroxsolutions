import { readCollection, readResource } from './read-document.js';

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
