import { z } from 'zod';
import type { UpstreamErrorMap } from './error-map.js';
import { toErrorObject } from './errors/to-error-document.js';
import type { Meta } from './primitives.js';
import { createUpstreamErrorTranslator, type UpstreamErrorAnswer } from './upstream-error.js';

/** What the fronted service promises in the `meta` of a `place.held` error. */
const heldMetaSchema = z.object({ holders: z.array(z.string()) });

const answers = {
  'place.blocked': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.blocked',
    detail: 'This place cannot be booked.',
  },
  'place.held': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.held',
    links: { type: 'https://example.com/problems/place-held' },
    meta: (upstream): Meta | undefined => {
      const parsed = heldMetaSchema.safeParse(upstream);
      return parsed.success ? parsed.data : undefined;
    },
  },
  'place.name_taken': {
    status: 409,
    title: 'Conflict',
    code: 'api.place.name_taken',
    source: { pointer: '/data/attributes/name' },
  },
  'place.sort_unknown': {
    status: 400,
    title: 'Bad Request',
    code: 'api.place.sort_unknown',
    source: { parameter: 'sort' },
  },
  'place.locale_unsupported': {
    status: 400,
    title: 'Bad Request',
    code: 'api.place.locale_unsupported',
    source: { header: 'Accept-Language' },
  },
} satisfies UpstreamErrorMap;
const fallback = { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' } satisfies UpstreamErrorAnswer;
const rendersFallback = { status: '502', code: 'api.upstream_failed', title: 'Bad Gateway' };

const translate = createUpstreamErrorTranslator(answers, fallback);

describe('createUpstreamErrorTranslator', () => {
  it('answers a mapped code with this transport answer, dropping what the upstream error carried', () => {
    const error = translate({
      errors: [
        { code: 'place.blocked', detail: 'Place is blocked', source: { pointer: '/data' }, meta: { placeId: 'p1' } },
      ],
    });

    expect(toErrorObject(error)).toStrictEqual({
      status: '409',
      code: 'api.place.blocked',
      title: 'Conflict',
      detail: 'This place cannot be booked.',
    });
  });

  it('answers the fallback for a code this transport never declared', () => {
    expect(toErrorObject(translate({ errors: [{ code: 'place.unknown' }] }))).toStrictEqual(rendersFallback);
  });

  it('answers the fallback for an error object carrying no code at all', () => {
    expect(toErrorObject(translate({ errors: [{ detail: 'something' }] }))).toStrictEqual(rendersFallback);
  });

  it('reads the first error object only', () => {
    const document = { errors: [{ code: 'place.unknown' }, { code: 'place.blocked' }] };

    expect(toErrorObject(translate(document))).toStrictEqual(rendersFallback);
  });

  it('renders the record a meta callback returns, which is its parse rather than the upstream meta', () => {
    const error = translate({ errors: [{ code: 'place.held', meta: { holders: ['a'], internal: 'x' } }] });

    expect(toErrorObject(error)).toStrictEqual({
      links: { type: 'https://example.com/problems/place-held' },
      status: '409',
      code: 'api.place.held',
      title: 'Conflict',
      meta: { holders: ['a'] },
    });
  });

  it('answers the fallback where a meta callback returns undefined', () => {
    const error = translate({ errors: [{ code: 'place.held', meta: { holders: 'a' } }] });

    expect(toErrorObject(error)).toStrictEqual(rendersFallback);
  });

  it.each([
    ['place.name_taken', { pointer: '/data/attributes/name' }],
    ['place.sort_unknown', { parameter: 'sort' }],
    ['place.locale_unsupported', { header: 'Accept-Language' }],
  ])('renders the source the answer to %s states, in place of the one the upstream error carried', (code, source) => {
    const error = translate({ errors: [{ code, source: { pointer: '/data/attributes/title' } }] });

    expect(toErrorObject(error).source).toStrictEqual(source);
  });

  it('renders no source where the answer states none, whatever the upstream error carried', () => {
    const error = translate({ errors: [{ code: 'place.blocked', source: { parameter: 'filter' } }] });

    expect(toErrorObject(error)).not.toHaveProperty('source');
  });

  it('renders the stated source beside what a meta callback reads', () => {
    const translateWithMeta = createUpstreamErrorTranslator(
      {
        'place.held': {
          status: 409,
          title: 'Conflict',
          code: 'api.place.held',
          source: { pointer: '/data/relationships/place' },
          meta: (upstream): Meta | undefined => {
            const parsed = heldMetaSchema.safeParse(upstream);
            return parsed.success ? parsed.data : undefined;
          },
        },
      },
      fallback,
    );

    const error = translateWithMeta({ errors: [{ code: 'place.held', meta: { holders: ['a'] } }] });

    expect(toErrorObject(error)).toStrictEqual({
      status: '409',
      code: 'api.place.held',
      title: 'Conflict',
      source: { pointer: '/data/relationships/place' },
      meta: { holders: ['a'] },
    });
  });
});
