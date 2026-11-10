import { BASE_ERROR_CODES } from './error-registry.js';
import { JsonApiError } from './jsonapi-error.js';
import { toErrorDocument, toErrorObject } from './to-error-document.js';

describe('toErrorObject', () => {
  it('renders the members every error carries, and no optional member it does not set', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.NOT_FOUND, code: 'thing.not_found' });

    expect(toErrorObject(error)).toStrictEqual({ status: '404', code: 'thing.not_found', title: 'Not Found' });
  });

  it('renders detail, source, links and meta where the error sets them', () => {
    const error = new JsonApiError({
      ...BASE_ERROR_CODES.CONFLICT,
      code: 'thing.still_held',
      detail: 'Two holders still hold the thing.',
      source: { pointer: '/data/attributes/holder' },
      links: { type: 'https://example.com/problems/still-held' },
      meta: { holders: ['a', 'b'] },
    });

    expect(toErrorObject(error)).toStrictEqual({
      links: { type: 'https://example.com/problems/still-held' },
      status: '409',
      code: 'thing.still_held',
      title: 'Conflict',
      detail: 'Two holders still hold the thing.',
      source: { pointer: '/data/attributes/holder' },
      meta: { holders: ['a', 'b'] },
    });
  });

  it('renders a detail that repeats the title', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.FORBIDDEN, code: 'thing.forbidden', detail: 'Forbidden' });

    expect(toErrorObject(error).detail).toBe('Forbidden');
  });
});

describe('toErrorDocument', () => {
  it('stamps the JSON:API version the document is written to', () => {
    const error = new JsonApiError({ ...BASE_ERROR_CODES.NOT_FOUND, code: 'thing.not_found' });

    expect(toErrorDocument(error)).toStrictEqual({
      errors: [{ status: '404', code: 'thing.not_found', title: 'Not Found' }],
      jsonapi: { version: '1.1' },
    });
  });

  it('keeps ready error objects beside thrown ones, in order', () => {
    const document = toErrorDocument([
      { status: '422', code: 'thing.invalid', detail: 'Required', source: { pointer: '/data/attributes/name' } },
      new JsonApiError({ ...BASE_ERROR_CODES.UNPROCESSABLE_ENTITY, code: 'thing.invalid' }),
    ]);

    expect(document.errors).toStrictEqual([
      { status: '422', code: 'thing.invalid', detail: 'Required', source: { pointer: '/data/attributes/name' } },
      { status: '422', code: 'thing.invalid', title: 'Unprocessable Entity' },
    ]);
  });

  it('refuses an empty list, which is not a legal error document', () => {
    expect(() => toErrorDocument([])).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ code: 'too_small', path: ['errors'] })] }),
    );
  });

  it('throws on an error object with no member, which the standard does not allow', () => {
    expect(() => toErrorDocument([{}])).toThrow('An error object carries at least one member.');
  });
});
