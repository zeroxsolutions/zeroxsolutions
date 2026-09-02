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
  it('hands back the rows plus the count the document carries in `meta`', () => {
    const doc = { data: [subject], meta: { total: 7 } };

    const { items, total } = readCollection(doc);

    expect(total).toBe(7);
    expect(items).toHaveLength(1);
    const name: string = items[0].name;
    expect(name).toBe('Maths');
  });

  it('falls back to the page length, so a document with no count never reports zero rows for a page that has some', () => {
    expect(readCollection({ data: [subject] }).total).toBe(1);
  });

  it('reads an empty collection as no rows rather than throwing', () => {
    const { items, total } = readCollection({ data: [], meta: { total: 0 } });

    expect(items).toEqual([]);
    expect(total).toBe(0);
  });
});
