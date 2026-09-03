import { describe, expect, it } from 'vitest';
import { linkSchema, paginationLinksSchema } from './primitives.js';

/**
 * The three forms JSON:API v1.1 permits a link value to take, and every member its link object may carry.
 *
 * Read from the specification's Links section: a link value is a string URI-reference, a link object, or `null` where
 * the link does not exist; a link object requires `href` and may add `rel`, `describedby`, `title`, `type`, `hreflang`
 * and `meta`. The v1.0 object carried `href` and `meta` alone, which is the shape this schema had while every document
 * it validated was stamped `1.1`.
 */
describe('linkSchema', () => {
  it('reads a bare URI-reference', () => {
    expect(linkSchema.parse('/v1/orgs/1/classes?page[offset]=20')).toBe('/v1/orgs/1/classes?page[offset]=20');
  });

  it('reads null, which is how the standard spells a link that does not exist', () => {
    expect(linkSchema.parse(null)).toBeNull();
  });

  it('keeps every member the standard defines on a link object', () => {
    const link = {
      href: '/v1/orgs/1/classes?page[offset]=20',
      rel: 'next',
      describedby: '/schemas/classes',
      title: 'Next page',
      type: 'application/vnd.api+json',
      hreflang: 'vi',
      meta: { total: 45 },
    };

    // The whole object back, not a subset: an undeclared member is STRIPPED rather than refused, so a `title` the
    // caller set would leave the document with nothing raised.
    expect(linkSchema.parse(link)).toEqual(link);
  });

  it('reads the multi-language form of hreflang', () => {
    expect(linkSchema.parse({ href: '/a', hreflang: ['vi', 'en'] })).toEqual({ href: '/a', hreflang: ['vi', 'en'] });
  });

  it('reads a describedby that is itself a link object, which the standard permits', () => {
    const link = { href: '/a', describedby: { href: '/schemas/classes', type: 'application/schema+json' } };

    expect(linkSchema.parse(link)).toEqual(link);
  });

  it('refuses a link object with no href, the one member the standard requires', () => {
    expect(linkSchema.safeParse({ title: 'Next page' }).success).toBe(false);
  });
});

describe('paginationLinksSchema', () => {
  it('takes null on every member, self included', () => {
    const links = { self: null, first: null, prev: null, next: null, last: null };

    expect(paginationLinksSchema.parse(links)).toEqual(links);
  });

  it('takes the five links a page carries', () => {
    const links = { self: '/c?p=1', first: '/c?p=0', prev: '/c?p=0', next: '/c?p=2', last: '/c?p=9' };

    expect(paginationLinksSchema.parse(links)).toEqual(links);
  });
});
