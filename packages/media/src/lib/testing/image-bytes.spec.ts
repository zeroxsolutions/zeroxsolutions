import { imageBytes, readImageBytes } from './image-bytes.js';

describe('the fixture an image fake reads', () => {
  it('reads back the format and size it wrote', () => {
    expect(readImageBytes(imageBytes({ format: 'image/png', width: 3000, height: 1 }))).toEqual({
      format: 'image/png',
      width: 3000,
      height: 1,
    });
  });

  it('defaults to what a phone takes, a 4032 x 3024 JPEG', () => {
    expect(readImageBytes(imageBytes())).toEqual({ format: 'image/jpeg', width: 4032, height: 3024 });
  });

  it('opens with the format signature a magic-byte check reads', () => {
    expect([...imageBytes({ format: 'image/png' }).subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect([...imageBytes({ format: 'image/jpeg' }).subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    const webp = imageBytes({ format: 'image/webp' });
    expect(new TextDecoder().decode(webp.subarray(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(webp.subarray(8, 12))).toBe('WEBP');
    expect(new TextDecoder().decode(imageBytes({ format: 'image/gif' }).subarray(0, 6))).toBe('GIF89a');
    expect(new TextDecoder().decode(imageBytes({ format: 'image/avif' }).subarray(4, 12))).toBe('ftypavif');
  });

  it('reads bytes it did not write as null', () => {
    expect(readImageBytes(Uint8Array.of(1, 2, 3))).toBeNull();
    expect(readImageBytes(new TextEncoder().encode('{"format":"image/tiff","width":1,"height":1}'))).toBeNull();
  });
});
