import { errorDocumentSchema, errorObjectSchema } from './error-document.js';

describe('errorDocumentSchema', () => {
  it('keeps a link object under the `about` and `type` links of an error object', () => {
    const document = {
      errors: [
        {
          status: '409',
          links: {
            about: { href: 'https://example.com/errors/1', title: 'This occurrence' },
            type: 'https://example.com/problems/conflict',
          },
        },
      ],
    };

    expect(errorDocumentSchema.parse(document)).toStrictEqual(document);
  });

  it('keeps the top-level `meta`, `links` and `jsonapi` members', () => {
    const document = {
      errors: [{ status: '500' }],
      meta: { retryable: false },
      links: { self: '/v1/things', describedby: { href: '/docs/errors' } },
      jsonapi: { version: '1.1' },
    };

    expect(errorDocumentSchema.parse(document)).toStrictEqual(document);
  });

  it('refuses an error document that also carries data', () => {
    expect(errorDocumentSchema.safeParse({ errors: [{ code: 'x' }], data: null }).success).toBe(false);
  });
});

describe('an error object', () => {
  it('is refused when it carries no member at all', () => {
    expect(errorObjectSchema.safeParse({}).success).toBe(false);
  });

  it('is read when it carries one member', () => {
    expect(errorObjectSchema.safeParse({ code: 'x' }).success).toBe(true);
  });
});
