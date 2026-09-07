import { describe, expect, it } from 'vitest';
import type { UpstreamErrorMap } from '../lib/shared/upstream-error-map.js';
import { toUpstreamError, type UpstreamErrorMeta } from './upstream-error.js';

const errors = {
  'place.place.blocked': { status: 409, code: 'api.place.blocked', message: 'This place cannot be booked.' },
} satisfies UpstreamErrorMap<UpstreamErrorMeta>;
const fallback: UpstreamErrorMeta = { status: 502, code: 'api.upstream_failed', message: 'The request could not be completed.' };

describe('toUpstreamError', () => {
  it('answers with THIS transport code and message for a mapped upstream code', () => {
    const error = toUpstreamError(errors, { code: 'place.place.blocked', message: 'Place is blocked' }, fallback);

    expect(error.status).toBe(409);
    expect(error.body).toEqual({ code: 'api.place.blocked', message: 'This place cannot be booked.' });
  });

  it('answers the fallback for a code this transport never declared', () => {
    const error = toUpstreamError(errors, { code: 'place.place.unknown', message: 'Whatever' }, fallback);

    expect(error.body.code).toBe('api.upstream_failed');
  });

  it('drops the upstream fields, whose paths name the SERVICE request shape', () => {
    const error = toUpstreamError(
      errors,
      { code: 'place.place.blocked', message: 'x', fields: [{ path: 'status', message: 'invalid' }] },
      fallback,
    );

    expect(error.body.fields).toBeUndefined();
  });
});
