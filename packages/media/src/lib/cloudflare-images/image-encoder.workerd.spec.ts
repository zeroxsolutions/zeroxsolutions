/// <reference types="@cloudflare/workers-types" />
import { env } from 'cloudflare:workers';
import { ImageDimensionsExceeded, ImageEncodingFailed, ImageFormatNotAccepted } from '../image-encoder/errors.js';
import type { EncodeImageOptions, EncodedImageFormat } from '../image-encoder/port.js';
import { CloudflareImageEncoder } from './image-encoder.js';
import {
  EXIF_MARKER_BYTES,
  GPS_LATITUDE_BYTES,
  GPS_LONGITUDE_BYTES,
  atBoundPngBytes,
  gifBytes,
  gpsJpegBytes,
  holdsBytes,
  overBoundPngBytes,
  streamOf,
  svgBytes,
  tiffBytes,
  undecodableBytes,
  widePngBytes,
} from './images.testing.js';

/** The binding the workerd project hands this file. */
const bindings = env as unknown as { IMAGES: ImagesBinding };

const PHOTO = {
  accept: ['image/jpeg', 'image/png', 'image/webp'],
  maxSide: 12000,
  resize: { fit: 'scale-down', width: 2048, height: 2048 },
  format: 'image/webp',
} as const satisfies EncodeImageOptions;

function encoder(): CloudflareImageEncoder {
  return new CloudflareImageEncoder(bindings.IMAGES);
}

/** What the call rejected with; a resolved call fails the case. */
async function rejectionOf(call: Promise<unknown>): Promise<unknown> {
  return call.then(
    () => {
      throw new Error('expected the encode to be refused, and it resolved');
    },
    (error: unknown) => error,
  );
}

describe('the offline Images binding', () => {
  it('answers 9520 for a TIFF and 9523 for bytes no decoder reads', async () => {
    const codeOf = (call: Promise<unknown>): Promise<unknown> =>
      call.then(
        () => 'resolved',
        (error: unknown) => (error as { code?: unknown }).code,
      );

    expect(await codeOf(bindings.IMAGES.info(streamOf(tiffBytes())))).toBe(9520);
    expect(await codeOf(bindings.IMAGES.info(streamOf(undecodableBytes())))).toBe(9523);
  });
});

describe('CloudflareImageEncoder over the Images binding', () => {
  it('re-encodes a JPEG as a WebP and answers the size it measured off its own output', async () => {
    const encoded = await encoder().encode(gpsJpegBytes(), PHOTO);

    expect(encoded).toMatchObject({ format: 'image/webp', width: 64, height: 48 });
    expect(new TextDecoder().decode(encoded.bytes.subarray(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(encoded.bytes.subarray(8, 12))).toBe('WEBP');
  });

  it('stores no position: the output holds neither the EXIF block nor the coordinates', async () => {
    const source = gpsJpegBytes();
    // Asserted on the input first, or a fixture that lost its EXIF would read as an encoder that stripped it.
    expect(holdsBytes(source, EXIF_MARKER_BYTES)).toBe(true);
    expect(holdsBytes(source, GPS_LATITUDE_BYTES)).toBe(true);
    expect(holdsBytes(source, GPS_LONGITUDE_BYTES)).toBe(true);

    const { bytes } = await encoder().encode(source, PHOTO);

    expect(holdsBytes(bytes, EXIF_MARKER_BYTES)).toBe(false);
    expect(holdsBytes(bytes, GPS_LATITUDE_BYTES)).toBe(false);
    expect(holdsBytes(bytes, GPS_LONGITUDE_BYTES)).toBe(false);
  });

  it('scales the long edge down to the box and keeps the ratio', async () => {
    expect(await encoder().encode(widePngBytes(), PHOTO)).toMatchObject({ width: 2048, height: 1 });
  });

  it('fills a cover box exactly, cropping what falls outside it', async () => {
    const encoded = await encoder().encode(widePngBytes(), {
      ...PHOTO,
      resize: { fit: 'cover', width: 1600, height: 600 },
    });

    expect(encoded).toMatchObject({ width: 1600, height: 600 });
    expect(await bindings.IMAGES.info(streamOf(encoded.bytes))).toMatchObject({ width: 1600, height: 600 });
  });

  it.each<EncodedImageFormat>(['image/webp', 'image/jpeg', 'image/png'])(
    'writes %s when asked for it',
    async (format) => {
      const encoded = await encoder().encode(gpsJpegBytes(), { ...PHOTO, format });

      expect(encoded.format).toBe(format);
      expect((await bindings.IMAGES.info(streamOf(encoded.bytes))).format).toBe(format);
    },
  );

  it('refuses an SVG, which the binding reads and answers no size for', async () => {
    expect(await rejectionOf(encoder().encode(svgBytes(), PHOTO))).toBeInstanceOf(ImageFormatNotAccepted);
  });

  it('refuses a TIFF through the code the binding answers for it', async () => {
    const refusal = await rejectionOf(encoder().encode(tiffBytes(), PHOTO));

    expect(refusal).toBeInstanceOf(ImageFormatNotAccepted);
    expect(refusal).toMatchObject({ cause: { code: 9520 } });
  });

  it('refuses a GIF the caller does not accept, and encodes it once the caller does', async () => {
    expect(await rejectionOf(encoder().encode(gifBytes(), PHOTO))).toBeInstanceOf(ImageFormatNotAccepted);

    await expect(
      encoder().encode(gifBytes(), { ...PHOTO, accept: [...PHOTO.accept, 'image/gif'] }),
    ).resolves.toMatchObject({ format: 'image/webp', width: 1, height: 1 });
  });

  it('refuses a side one pixel past the bound, carrying the bound and the side', async () => {
    const refusal = await rejectionOf(encoder().encode(overBoundPngBytes(), PHOTO));

    expect(refusal).toBeInstanceOf(ImageDimensionsExceeded);
    expect(refusal).toMatchObject({ limit: 12000, length: 12001 });
  });

  it('takes a side exactly at the bound', async () => {
    await expect(encoder().encode(atBoundPngBytes(), PHOTO)).resolves.toMatchObject({ width: 2048, height: 1 });
  });

  it('raises ImageEncodingFailed for bytes no decoder reads, with the binding error as its cause', async () => {
    const refusal = await rejectionOf(encoder().encode(undecodableBytes(), PHOTO));

    expect(refusal).toBeInstanceOf(ImageEncodingFailed);
    expect(refusal).toMatchObject({ cause: { code: 9523 } });
  });
});
