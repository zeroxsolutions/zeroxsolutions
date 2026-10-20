import { ImageEncodingFailed, ImageFormatNotAccepted } from '../image-encoder/errors.js';
import type { EncodeImageOptions } from '../image-encoder/port.js';
import { FakeImageEncoder } from './fake-image-encoder.js';
import { imageBytes, readImageBytes } from './image-bytes.js';

const PHOTO: EncodeImageOptions = {
  accept: ['image/jpeg', 'image/png', 'image/webp'],
  maxSide: 12000,
  resize: { fit: 'scale-down', width: 2048, height: 2048 },
  format: 'image/webp',
};

const HERO: EncodeImageOptions = { ...PHOTO, resize: { fit: 'cover', width: 1600, height: 600 } };

describe('FakeImageEncoder', () => {
  it('scales the long edge down to the box, keeps the ratio, and answers bytes naming that size', async () => {
    const encoded = await new FakeImageEncoder().encode(imageBytes(), PHOTO);

    expect(encoded).toMatchObject({ format: 'image/webp', width: 2048, height: 1536 });
    expect(readImageBytes(encoded.bytes)).toEqual({ format: 'image/webp', width: 2048, height: 1536 });
  });

  it('never enlarges an image already inside the box', async () => {
    expect(await new FakeImageEncoder().encode(imageBytes({ width: 64, height: 48 }), PHOTO)).toMatchObject({
      width: 64,
      height: 48,
    });
  });

  it('fills a cover box exactly, whatever the input', async () => {
    expect(await new FakeImageEncoder().encode(imageBytes({ width: 3000, height: 1 }), HERO)).toMatchObject({
      width: 1600,
      height: 600,
    });
  });

  it('records each encode it answered, with its options', async () => {
    const encoder = new FakeImageEncoder();
    const bytes = imageBytes();

    await encoder.encode(bytes, PHOTO);

    expect(encoder.calls).toEqual([{ bytes, options: PHOTO }]);
  });

  it('fails as many calls as were queued, with the error each was given, then answers again', async () => {
    const encoder = new FakeImageEncoder();
    const refusal = new ImageFormatNotAccepted();
    encoder.failNext();
    encoder.failNext(refusal);

    await expect(encoder.encode(imageBytes(), PHOTO)).rejects.toBeInstanceOf(ImageEncodingFailed);
    await expect(encoder.encode(imageBytes(), PHOTO)).rejects.toBe(refusal);
    await expect(encoder.encode(imageBytes(), PHOTO)).resolves.toMatchObject({ width: 2048 });
    expect(encoder.calls).toHaveLength(1);
  });

  it('refuses nothing on its own: a side past the bound and a format outside accept both encode', async () => {
    const encoder = new FakeImageEncoder();

    await expect(encoder.encode(imageBytes({ width: 12001, height: 1 }), PHOTO)).resolves.toBeDefined();
    await expect(encoder.encode(imageBytes({ format: 'image/gif' }), PHOTO)).resolves.toBeDefined();
  });

  it('throws a plain error, not a refusal, for bytes the fixture did not write', async () => {
    const failure = await new FakeImageEncoder().encode(Uint8Array.of(1, 2, 3), PHOTO).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(ImageEncodingFailed);
    expect(failure).not.toBeInstanceOf(ImageFormatNotAccepted);
  });
});
