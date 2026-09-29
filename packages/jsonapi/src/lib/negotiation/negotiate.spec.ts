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

  it('returns a 406 when every Accept JSON:API media type carries a disallowed parameter', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8`, 'test')?.status).toBe(406);
  });

  it('passes an Accept whose unacceptable members sit beside one acceptable member', () => {
    expect(
      negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8, ${JSON_API_MEDIA_TYPE}`, 'test'),
    ).toBeNull();
  });

  it('allows the ext/profile parameters', () => {
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"`, 'test')).toBeNull();
    // An ext URI is only servable where the surface names it supported; an empty supported set is a 415.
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
    expect(negotiateJsonApi(`${JSON_API_MEDIA_TYPE}; charset=utf-8`, undefined, 'test')?.source).toEqual({
      header: 'Content-Type',
    });
    expect(negotiateJsonApi(undefined, `${JSON_API_MEDIA_TYPE}; charset=utf-8`, 'test')?.source).toEqual({
      header: 'Accept',
    });
  });
});

const J = JSON_API_MEDIA_TYPE;
const EXT = 'https://example.com/ext/atomic';

describe('negotiateJsonApi as the standard states it', () => {
  it.each([
    // [contentType, accept, supported extensions, expected status or null]
    // Accept: only JSON:API instances decide, and only their media type parameters.
    [undefined, `${J};q=0.9`, [], null],
    [undefined, `${J};q=0`, [], null],
    [undefined, `${J}; charset=utf-8, */*`, [], 406],
    [undefined, `${J}; ext="${EXT}"`, [], 406],
    [undefined, `${J}; charset=utf-8, ${J}; ext="${EXT}"`, [], 406],
    [undefined, `${J}; ext="${EXT}", ${J}`, [], null],
    [undefined, `${J}; ext="${EXT}"`, [EXT], null],
    // An Accept that names no JSON:API instance is one the standard sets no rule for.
    [undefined, '*/*', [], null],
    [undefined, 'text/html', [], null],
    [undefined, 'application/json, text/plain', [], null],
    [undefined, '', [], null],
    // Content-Type: only the JSON:API media type is judged.
    [`${J}; ext="${EXT}"`, undefined, [], 415],
    [`${J}; ext="${EXT}"`, undefined, [EXT], null],
    [`${J}; profile="https://example.com/p"`, undefined, [], null],
    // `q` names no weight on Content-Type; it is a parameter like any other.
    [`${J};q=1`, undefined, [], 415],
    // A Content-Type naming another media type, or none, is one the standard sets no rule for.
    ['application/json', undefined, [], null],
    ['*/*', undefined, [], null],
    ['', undefined, [], null],
  ] as const)('Content-Type %s, Accept %s, extensions %s: %s', (contentType, accept, supported, expected) => {
    const error = negotiateJsonApi(contentType, accept, 'test', new Set(supported));
    expect(error?.status ?? null).toBe(expected);
  });
});
