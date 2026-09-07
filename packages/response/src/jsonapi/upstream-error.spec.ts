import { describe, expect, it } from 'vitest';
import type { UpstreamErrorMap } from '../lib/shared/upstream-error-map.js';
import { toUpstreamError, type UpstreamErrorMeta } from './upstream-error.js';

const errors = {
  'place.blocked': { status: 409, title: 'Conflict', code: 'api.place.blocked', detail: 'This place cannot be booked.' },
} satisfies UpstreamErrorMap<UpstreamErrorMeta>;
const fallback: UpstreamErrorMeta = { status: 502, title: 'Bad Gateway', code: 'api.upstream_failed' };

describe('toUpstreamError', () => {
  it('answers with THIS transport code and detail for a mapped upstream code', () => {
    const error = toUpstreamError(errors, { errors: [{ code: 'place.blocked', detail: 'Place is blocked' }] }, fallback);

    expect(error.status).toBe(409);
    expect(error.code).toBe('api.place.blocked');
    expect(error.message).toBe('This place cannot be booked.');
  });

  it('answers the fallback for a code this transport never declared', () => {
    const error = toUpstreamError(errors, { errors: [{ code: 'place.unknown' }] }, fallback);

    expect(error.code).toBe('api.upstream_failed');
  });

  it('answers the fallback for an error object carrying no code at all', () => {
    const error = toUpstreamError(errors, { errors: [{ detail: 'something' }] }, fallback);

    expect(error.code).toBe('api.upstream_failed');
  });
});
