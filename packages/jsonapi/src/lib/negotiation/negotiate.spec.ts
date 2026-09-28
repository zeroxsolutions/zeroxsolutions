import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { negotiateJsonApi } from './negotiate.js';

describe('negotiateJsonApi', () => {
  it('passes clean headers (no parameters)', () => {
    expect(negotiateJsonApi(undefined, JSON_API_MEDIA_TYPE, 'test')).toBeNull();
    expect(negotiateJsonApi(JSON_API_MEDIA_TYPE, undefined, 'test')).toBeNull();
  });

  it('returns a 415 when Content-Type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(`${JSON_API_MEDIA_TYPE}; charset=utf-8`, undefined, 'test')?.status).toBe(415);
  });

  it('returns a 415 when Content-Type names another media type', () => {
    expect(negotiateJsonApi('application/json', undefined, 'test')?.status).toBe(415);
  });

  it('returns a 406 when every Accept JSON:API media type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8`, 'test')?.status).toBe(406);
  });

  it('returns a 406 when no Accept member names a range this surface answers', () => {
    expect(negotiateJsonApi(undefined, 'text/html', 'test')?.status).toBe(406);
    expect(negotiateJsonApi(undefined, 'application/json, text/plain', 'test')?.status).toBe(406);
  });

  it('returns a 406 for an EMPTY Accept, which is a zero-member list rather than an absent header', () => {
    expect(negotiateJsonApi(undefined, '', 'test')?.status).toBe(406);
  });

  it('passes an Accept naming a wildcard range', () => {
    expect(negotiateJsonApi(undefined, '*/*', 'test')).toBeNull();
    expect(negotiateJsonApi(undefined, 'application/*', 'test')).toBeNull();
  });

  it('passes an Accept whose unacceptable members sit beside one acceptable member', () => {
    expect(negotiateJsonApi(undefined, `text/html, ${JSON_API_MEDIA_TYPE}`, 'test')).toBeNull();
  });

  it('allows the ext/profile parameters', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"`, 'test')).toBeNull();
    // An ext URI is only servable where the surface names it supported (S2); an empty supported set is a 415.
    expect(
      negotiateJsonApi(
        `${JSON_API_MEDIA_TYPE}; ext="https://example.com/e"`,
        undefined,
        'test',
        new Set(['https://example.com/e']),
      ),
    ).toBeNull();
  });

  it('names the offending header on the error it returns', () => {
    expect(negotiateJsonApi('application/json', undefined, 'test')?.source).toEqual({ header: 'Content-Type' });
    expect(negotiateJsonApi(undefined, 'text/html', 'test')?.source).toEqual({ header: 'Accept' });
  });
});

const J = JSON_API_MEDIA_TYPE;
const EXT = 'https://example.com/ext/atomic';

describe('negotiateJsonApi as the standard states it', () => {
  it.each([
    // [contentType, accept, supported extensions, expected status or null]
    [undefined, `${J};q=0.9`, [], null],
    [undefined, `${J};q=0`, [], 406],
    [undefined, `${J};q=0, */*`, [], 406],
    [undefined, `${J}; charset=utf-8, */*`, [], 406],
    [undefined, '*/*', [], null],
    [undefined, `${J}; ext="${EXT}"`, [], 406],
    [undefined, `${J}; ext="${EXT}", ${J}`, [], null],
    [undefined, `${J}; ext="${EXT}"`, [EXT], null],
    [`${J}; ext="${EXT}"`, undefined, [], 415],
    [`${J}; ext="${EXT}"`, undefined, [EXT], null],
    ['*/*', undefined, [], 415],
    ['application/*', undefined, [], 415],
    ['', undefined, [], 415],
    [`${J}; profile="https://example.com/p"`, undefined, [], null],
    // `q` names no weight on Content-Type - it is a parameter like any other, so this is 415 on two counts.
    [`${J};q=1;foo=bar`, undefined, [], 415],
  ] as const)('Content-Type %p, Accept %p, extensions %p: %p', (contentType, accept, supported, expected) => {
    const error = negotiateJsonApi(contentType, accept, 'test', new Set(supported));
    expect(error?.status ?? null).toBe(expected);
  });
});
