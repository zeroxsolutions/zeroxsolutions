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

  it('returns a 415 when Content-Type names another media type', () => {
    expect(negotiateJsonApi('application/json', undefined)?.status).toBe(415);
  });

  it('returns a 406 when every Accept JSON:API media type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8`)?.status).toBe(406);
  });

  it('returns a 406 when no Accept member names a range this surface answers', () => {
    expect(negotiateJsonApi(undefined, 'text/html')?.status).toBe(406);
    expect(negotiateJsonApi(undefined, 'application/json, text/plain')?.status).toBe(406);
  });

  it('returns a 406 for an EMPTY Accept, which is a zero-member list rather than an absent header', () => {
    expect(negotiateJsonApi(undefined, '')?.status).toBe(406);
  });

  it('passes an Accept naming a wildcard range', () => {
    expect(negotiateJsonApi(undefined, '*/*')).toBeNull();
    expect(negotiateJsonApi(undefined, 'application/*')).toBeNull();
  });

  it('passes an Accept whose unacceptable members sit beside one acceptable member', () => {
    expect(negotiateJsonApi(undefined, `text/html, ${JSON_API_MEDIA_TYPE}`)).toBeNull();
  });

  it('allows the ext/profile parameters', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"`)).toBeNull();
    expect(negotiateJsonApi(`${JSON_API_MEDIA_TYPE}; ext="https://example.com/e"`, undefined)).toBeNull();
  });

  it('names the offending header on the error it returns', () => {
    expect(negotiateJsonApi('application/json', undefined)?.source).toEqual({ header: 'Content-Type' });
    expect(negotiateJsonApi(undefined, 'text/html')?.source).toEqual({ header: 'Accept' });
  });
});
