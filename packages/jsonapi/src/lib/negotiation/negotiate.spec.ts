import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response/jsonapi';
import { negotiateJsonApi } from './negotiate.js';

describe('negotiateJsonApi', () => {
  it('passes clean headers (no parameters)', () => {
    expect(negotiateJsonApi(undefined, JSON_API_MEDIA_TYPE)).toBeNull();
    expect(negotiateJsonApi(JSON_API_MEDIA_TYPE, undefined)).toBeNull();
  });

  it('returns a 415 when Content-Type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(`${JSON_API_MEDIA_TYPE}; charset=utf-8`, undefined)?.status).toBe(415);
  });

  it('returns a 406 when every Accept JSON:API media type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8`)?.status).toBe(406);
  });

  it('allows the ext/profile parameters', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"`)).toBeNull();
  });
});
