import { createJsonApiErrors } from './json-api-errors.js';

const API_CODES = ['api.place.not_found', 'api.upstream_failed'] as const;
const CATALOGUE_CODES = ['catalogue.place.not_found', 'catalogue.region.not_found'] as const;

const { error, translator, entry } = createJsonApiErrors(API_CODES);
const fallback = { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' } as const;

class PlaceMissing extends Error {
  readonly placeId = 'p1';
}

error({ status: 404, title: 'Not Found', code: 'api.place.not_found' });
// @ts-expect-error - a code the consumer's list does not carry
error({ status: 404, title: 'Not Found', code: 'api.plcae.not_found' });
// @ts-expect-error - a misspelled optional key, which an inferred argument would otherwise let through
error({ status: 404, title: 'Not Found', code: 'api.place.not_found', detial: 'No place.' });
// @ts-expect-error - a thrown answer's meta is data, not the reader an upstream answer carries
error({ status: 404, title: 'Not Found', code: 'api.place.not_found', meta: () => ({}) });

translator(
  CATALOGUE_CODES,
  { 'catalogue.place.not_found': { status: 404, title: 'Not Found', code: 'api.place.not_found' } },
  fallback,
);
translator(
  CATALOGUE_CODES,
  // @ts-expect-error - a key the fronted service never renders, which would never match
  { 'catalogue.place.not_fuond': { status: 404, title: 'Not Found', code: 'api.place.not_found' } },
  fallback,
);
translator(
  CATALOGUE_CODES,
  // @ts-expect-error - an answer whose code the consumer's list does not carry
  { 'catalogue.place.not_found': { status: 404, title: 'Not Found', code: 'api.plcae.not_found' } },
  fallback,
);
translator(
  CATALOGUE_CODES,
  // @ts-expect-error - a misspelled optional key in a mapped answer
  { 'catalogue.place.not_found': { status: 404, title: 'Not Found', code: 'api.place.not_found', detial: 'x' } },
  fallback,
);
translator(
  CATALOGUE_CODES,
  {
    'catalogue.place.not_found': {
      status: 404,
      title: 'Not Found',
      code: 'api.place.not_found',
      source: { pointer: '/data/relationships/place' },
    },
  },
  fallback,
);
translator(
  CATALOGUE_CODES,
  // @ts-expect-error - a misspelled source key in a mapped answer
  { 'catalogue.place.not_found': { status: 404, title: 'Not Found', code: 'api.place.not_found', sorce: {} } },
  fallback,
);
translator(
  CATALOGUE_CODES,
  {
    'catalogue.place.not_found': {
      status: 404,
      title: 'Not Found',
      code: 'api.place.not_found',
      // @ts-expect-error - a member the standard's source does not define
      source: { pointr: '/data' },
    },
  },
  fallback,
);
translator(
  CATALOGUE_CODES,
  {},
  // @ts-expect-error - a fallback answers a code nothing recognised, so it names no slot of the request
  { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed', source: { pointer: '/data' } },
);
// @ts-expect-error - a fallback whose code the consumer's list does not carry
translator(CATALOGUE_CODES, {}, { status: 502, title: 'Bad Gateway', code: 'api.upstream_fialed' });

entry(PlaceMissing, { status: 404, title: 'Not Found', code: 'api.place.not_found', meta: (e) => ({ id: e.placeId }) });
// @ts-expect-error - a domain answer whose code the consumer's list does not carry
entry(PlaceMissing, { status: 404, title: 'Not Found', code: 'api.plcae.not_found' });

describe('createJsonApiErrors types', () => {
  it('is checked by the compiler, not at runtime', () => {
    expect(true).toBe(true);
  });
});
