/**
 * Images a real decoder reads, for the specs that drive the adapters against the Cloudflare bindings. Each is
 * held as base64, so this file is plain ASCII and needs no loader inside workerd, and each is decoded afresh
 * per call so no case can change what another encodes.
 */

/** The bytes `base64` spells. */
function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

/**
 * A 64 x 48 JPEG of 602 bytes, written once by sharp. Its EXIF block carries a GPS position: 21 degrees
 * 1 minute 30 seconds north, 105 degrees 51 minutes 0 seconds east.
 */
const GPS_JPEG_BASE64 =
  '/9j/4QE6RXhpZgAASUkqAAgAAAAIAA8BAgAEAAAAZTJlABIBAwABAAAAAQAAABoBBQABAAAAbgAAABsBBQABAAAAdgAAACgBAwAB' +
  'AAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAfgAAACWIBAABAAAAzAAAAAAAAAA4YwAA6AMAADhjAADoAwAABgAAkAcABAAAADAy' +
  'MTABkQcABAAAAAECAwAAoAcABAAAADAxMDABoAMAAQAAAP//AAACoAQAAQAAAEAAAAADoAQAAQAAADAAAAAAAAAABAABAAIAAgAA' +
  'AE4AAAACAAUAAwAAABoBAAADAAIAAgAAAEUAAAAEAAUAAwAAAAIBAAAAAAAAaQAAAAEAAAAzAAAAAQAAAAAAAAABAAAAFQAAAAEA' +
  'AAABAAAAAQAAAB4AAAABAAAA/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJT' +
  'UjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P' +
  'T09PT09P/8AAEQgAMABAAwEiAAIRAQMRAf/EABUAAQEAAAAAAAAAAAAAAAAAAAAF/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABUB' +
  'AQEAAAAAAAAAAAAAAAAAAAAF/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AngL6CAAAAAAAAAAAAAAAAAAAAAA/' +
  '/9k=';

export function gpsJpegBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(GPS_JPEG_BASE64);
}

/** `Exif\0\0`, the six bytes that open the APP1 segment an EXIF block lives in. */
export const EXIF_MARKER_BYTES = Uint8Array.of(0x45, 0x78, 0x69, 0x66, 0x00, 0x00);

/** The GPS latitude tag's three little-endian RATIONAL pairs as the JPEG above stores them: 21/1, 1/1, 30/1. */
export const GPS_LATITUDE_BYTES = Uint8Array.of(
  21,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  30,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
);

/** The longitude tag's, the same way: 105/1, 51/1, 0/1. */
export const GPS_LONGITUDE_BYTES = Uint8Array.of(
  105,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  51,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
);

/** A 3000 x 1 one-bit greyscale PNG of 70 bytes, wider than any box a spec fits it to. */
const WIDE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAC7gAAAABAQAAAABmrN6TAAAADUlEQVR42mNgGAUDAQABeAABPE+B+QAAAABJRU5ErkJggg==';

export function widePngBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(WIDE_PNG_BASE64);
}

/**
 * A 12000 x 1 greyscale PNG of 113 bytes, a side exactly at the bound the specs set. Written once by
 * `sharp({ create: { width: 12000, height: 1, channels: 3, background: '#000' } }).toColourspace('b-w').png()`.
 */
const AT_BOUND_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAALuAAAAABCAAAAAA2tFnLAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAI0lEQVRo3u3BMQEAAADCoPVP' +
  'bQ0PoAAAAAAAAAAAAAAA4MAALuEAAV/G56sAAAAASUVORK5CYII=';

export function atBoundPngBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(AT_BOUND_PNG_BASE64);
}

/** A 12001 x 1 one-bit greyscale PNG of 77 bytes, one pixel past the bound the specs set. */
const OVER_BOUND_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAALuEAAAABAQAAAADUZlCEAAAAFElEQVR42mNgGAWjYBSMglEw/AAABd4AAbgRR8cAAAAASUVORK5C' + 'YII=';

export function overBoundPngBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(OVER_BOUND_PNG_BASE64);
}

/** A 1 x 1 TIFF of 226 bytes, written by sharp: a format the binding reads the type of and does not take. */
const TIFF_BASE64 =
  'SUkqAAwAAAAzZpkADwAAAQMAAQAAAAEAAAABAQMAAQAAAAEAAAACAQMAAwAAANYAAAADAQMAAQAAAAEAAAAGAQMAAQAAAAIAAAAR' +
  'AQQAAQAAAAgAAAASAQMAAQAAAAEAAAAVAQMAAQAAAAMAAAAWAQMAAQAAAAABAAAXAQQAAQAAAAMAAAAaAQUAAQAAAMYAAAAbAQUA' +
  'AQAAAM4AAAAcAQMAAQAAAAEAAAAoAQMAAQAAAAIAAABTAQMAAwAAANwAAAAAAAAAMzPLAAAACAAzM8sAAAAIAAgACAAIAAEAAQAB' +
  'AA==';

export function tiffBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(TIFF_BASE64);
}

/** A 1 x 1 GIF of 43 bytes, the smallest a decoder reads. */
const GIF_BASE64 = 'R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';

export function gifBytes(): Uint8Array<ArrayBuffer> {
  return bytesOf(GIF_BASE64);
}

/** An SVG: the binding reads it and answers its format with no pixel size. */
export function svgBytes(): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>'),
  );
}

/** A PDF header: bytes no image decoder reads. */
export function undecodableBytes(): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(new TextEncoder().encode('%PDF-1.7'));
}

/** Whether `haystack` holds `needle` as an unbroken run of bytes. */
export function holdsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    let matched = 0;
    while (matched < needle.length && haystack[start + matched] === needle[matched]) matched += 1;
    if (matched === needle.length) return true;
  }
  return false;
}

/** A one-chunk stream over `bytes`, for asking the binding what an encode wrote. */
export function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller): void {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}
