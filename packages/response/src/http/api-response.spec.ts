import { z } from 'zod';
import { errorResponse, listResponse, okResponse } from './api-response.js';

const subjectSchema = z.object({ id: z.uuid(), name: z.string() });
const subject = { id: '01920000-0000-7000-8000-000000000000', name: 'Algebra' };

describe('okResponse', () => {
  it('publishes the projection itself as the body', () => {
    const schema = okResponse('Subject', subjectSchema).content['application/json'].schema;

    expect(schema).toBe(subjectSchema);
  });
});

describe('listResponse', () => {
  it('wraps the ITEM schema in the carrier, so no route restates it', () => {
    const schema = listResponse('Subjects', subjectSchema).content['application/json'].schema;

    expect(schema.parse({ items: [subject], total: 1 })).toEqual({ items: [subject], total: 1 });
  });

  it('rejects a bare array - the carrier is the contract, not a convention', () => {
    const schema = listResponse('Subjects', subjectSchema).content['application/json'].schema;

    expect(() => schema.parse([subject])).toThrow();
  });

  it('validates each item through the schema it was given', () => {
    const schema = listResponse('Subjects', subjectSchema).content['application/json'].schema;

    expect(() => schema.parse({ items: [{ id: 'not-a-uuid', name: 'Algebra' }], total: 1 })).toThrow();
  });
});

describe('errorResponse', () => {
  it('answers the one error body every status shares', () => {
    const schema = errorResponse('Not found').content['application/json'].schema;

    expect(schema.parse({ code: 'academics.class.not_found', message: 'Class not found' })).toEqual({
      code: 'academics.class.not_found',
      message: 'Class not found',
    });
  });
});
