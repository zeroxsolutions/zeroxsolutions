import { toRequestDocument } from './request-document.js';

const created = toRequestDocument('items', {
  attributes: { startsAt: '09:00' },
  relationships: { place: { type: 'places', id: 'p1' } },
});
const createdType: 'items' = created.data.type;
const placeType: 'places' = created.data.relationships.place.data.type;
const startsAt: string = created.data.attributes.startsAt;
// @ts-expect-error - a document handed no id carries none
const createdId = created.data.id;

const updated = toRequestDocument('items', { id: 'i1', attributes: { startsAt: '10:00' } });
const updatedId: string = updated.data.id;
// @ts-expect-error - a document handed no relationships carries none
const updatedRelationships = updated.data.relationships;

const tagged = toRequestDocument('items', { relationships: { tags: [{ type: 'tags', id: 't1' }], place: null } });
const tagType: 'tags' = tagged.data.relationships.tags.data[0].type;
const cleared: null = tagged.data.relationships.place.data;

describe('the request document a client builds', () => {
  it('costs nothing at runtime', () => {
    void [createdType, placeType, startsAt, createdId, updatedId, updatedRelationships, tagType, cleared];
    expect(true).toBe(true);
  });
});
