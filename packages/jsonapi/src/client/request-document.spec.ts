import { toRequestDocument } from './request-document.js';

describe('toRequestDocument', () => {
  it('wraps the attributes in one resource object of the type', () => {
    expect(toRequestDocument('trips', { attributes: { name: 'Hue' } })).toEqual({
      data: { type: 'trips', attributes: { name: 'Hue' } },
    });
  });

  it('names the id an update carries', () => {
    expect(toRequestDocument('trips', { id: 't1', attributes: { name: 'Hue' } }).data.id).toBe('t1');
  });

  it('writes each relationship as its linkage', () => {
    const document = toRequestDocument('items', {
      relationships: { place: { type: 'places', id: 'p1' }, tags: [{ type: 'tags', id: 't1' }], region: null },
    });

    expect(document.data.relationships).toEqual({
      place: { data: { type: 'places', id: 'p1' } },
      tags: { data: [{ type: 'tags', id: 't1' }] },
      region: { data: null },
    });
  });

  it('leaves out every member it was not handed', () => {
    expect(Object.keys(toRequestDocument('trips', {}).data)).toEqual(['type']);
  });
});
