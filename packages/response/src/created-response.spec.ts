import { createdResponse } from './created-response.js';

describe('createdResponse', () => {
  const document = { data: { type: 'trips', id: 't1', attributes: {}, links: { self: '/trips/t1' } } };

  it('answers the document, 201 and the Location header, in the order c.json takes them', () => {
    expect(createdResponse(document, '/trips/t1')).toEqual([document, 201, { Location: '/trips/t1' }]);
  });

  it('answers a document whose resource carries no self link', () => {
    const bare = { data: { type: 'trips', id: 't1', attributes: {} } };
    expect(createdResponse(bare, '/trips/t1')[2]).toEqual({ Location: '/trips/t1' });
  });

  it('throws when the self link and the location differ, which the standard forbids', () => {
    expect(() => createdResponse(document, '/trips/t2')).toThrow('/trips/t2');
  });

  it('reads the href of a self link object', () => {
    const linked = { data: { ...document.data, links: { self: { href: '/trips/t1' } } } };
    expect(() => createdResponse(linked, '/trips/t1')).not.toThrow();
  });
});
