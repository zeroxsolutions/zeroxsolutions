import { ImageDimensionsExceeded, ImageEncodingFailed, ImageFormatNotAccepted } from './errors.js';

/** A provider's error as one arrives: its text names what the upload held. */
const PROVIDER_ERROR = new Error('could not decode upload of mai@example.com');

describe('the encoder refusals', () => {
  it.each([
    ['ImageFormatNotAccepted', new ImageFormatNotAccepted({ cause: PROVIDER_ERROR }), 'Image format not accepted'],
    [
      'ImageDimensionsExceeded',
      new ImageDimensionsExceeded({ limit: 12000, length: 12001 }, { cause: PROVIDER_ERROR }),
      'Image dimensions exceeded',
    ],
    ['ImageEncodingFailed', new ImageEncodingFailed({ cause: PROVIDER_ERROR }), 'Image encoding failed'],
  ])('%s keeps a constant message and the provider error only as its cause', (name, refusal, message) => {
    expect(refusal).toBeInstanceOf(Error);
    expect(refusal.name).toBe(name);
    expect(refusal.message).toBe(message);
    expect(refusal.cause).toBe(PROVIDER_ERROR);
  });

  it('carries the bound and the side that exceeded it', () => {
    expect(new ImageDimensionsExceeded({ limit: 12000, length: 12001 })).toMatchObject({ limit: 12000, length: 12001 });
  });

  it('is one class per meaning, so catching one never catches another', () => {
    expect(new ImageEncodingFailed()).not.toBeInstanceOf(ImageFormatNotAccepted);
    expect(new ImageFormatNotAccepted()).not.toBeInstanceOf(ImageEncodingFailed);
  });
});
