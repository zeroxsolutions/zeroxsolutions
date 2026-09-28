import { JSON_API_MEDIA_TYPE } from '@zeroxsolutions/response';
import { extensionsOf, isJsonApiWithDisallowedParams, parseMediaType } from './media-type.js';

describe('parseMediaType', () => {
  it('reads q as the weight, not as a media type parameter', () => {
    const parsed = parseMediaType(`${JSON_API_MEDIA_TYPE};q=0.9`);
    expect(parsed.weight).toBe(0.9);
    expect(isJsonApiWithDisallowedParams(parsed)).toBe(false);
  });

  it('stops parameters at q, as RFC 9110 12.4.2 does', () => {
    expect([...parseMediaType(`${JSON_API_MEDIA_TYPE}; ext="a"; q=0.5; x=1`).params.keys()]).toEqual(['ext']);
  });

  it('weighs a member without q at 1', () => {
    expect(parseMediaType(JSON_API_MEDIA_TYPE).weight).toBe(1);
  });

  it('reads q as a parameter rather than a weight where readWeight is false', () => {
    const parsed = parseMediaType(`${JSON_API_MEDIA_TYPE}; q=1; foo=bar`, { readWeight: false });
    expect([...parsed.params.keys()]).toEqual(['q', 'foo']);
    expect(parsed.weight).toBe(1);
  });

  it('reads the extension URIs of ext', () => {
    expect(extensionsOf(parseMediaType(`${JSON_API_MEDIA_TYPE}; ext="https://a.test/e https://b.test/e"`))).toEqual([
      'https://a.test/e',
      'https://b.test/e',
    ]);
  });
});
