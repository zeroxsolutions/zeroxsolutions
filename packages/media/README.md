# @zeroxsolutions/media

The media seams: an image encoder, an image store and a video host, the refusals each raises, the
Cloudflare Images, R2 and Cloudflare Stream adapters behind them, and the fakes a spec stands in with.

What it does not own is the product's policy. The sizes an image is fitted to, the formats a product
takes, the longest side it allows, the key an object is kept under, the wire code a refusal answers and
whether a deploy has a Stream account are the product's, and each is a parameter here with no default.

## Install

```sh
pnpm add @zeroxsolutions/media
```

## Entries

| Import                                    | Holds                                                               | Needs installed                                |
| ----------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------- |
| `@zeroxsolutions/media`                   | the three ports, their refusals, `UnconfiguredVideoHost`            | nothing                                        |
| `@zeroxsolutions/media/cloudflare-images` | `CloudflareImageEncoder` over an Images binding                     | `@cloudflare/workers-types`                    |
| `@zeroxsolutions/media/r2`                | `R2ImageStore` over an R2 bucket binding                            | `@cloudflare/workers-types`                    |
| `@zeroxsolutions/media/cloudflare-stream` | `CloudflareStreamVideoHost` over Stream's REST API                  | `zod`, `@zeroxsolutions/cosmic` (for `IClock`) |
| `@zeroxsolutions/media/testing`           | `FakeImageEncoder`, `FakeImageStore`, `FakeVideoHost`, `imageBytes` | nothing                                        |

The root imports no provider, so a package that names a port or catches a refusal installs no
provider's peer. Every peer is optional and needed only by the entry that names it.

## Encoding an image

```ts
import type { EncodeImageOptions } from '@zeroxsolutions/media';
import { CloudflareImageEncoder } from '@zeroxsolutions/media/cloudflare-images';

/** A hero image: fills the box exactly and crops what falls outside it. */
const HERO: EncodeImageOptions = {
  accept: ['image/jpeg', 'image/png', 'image/webp'],
  maxSide: 12000,
  resize: { fit: 'cover', width: 1600, height: 600 },
  format: 'image/webp',
};

/** A photograph: the long edge scaled down to 2048, the ratio kept, never enlarged. */
const PHOTO: EncodeImageOptions = { ...HERO, resize: { fit: 'scale-down', width: 2048, height: 2048 } };

const encoder = new CloudflareImageEncoder(env.IMAGES);
const { bytes, format, width, height } = await encoder.encode(upload, PHOTO);
```

The format is read from the bytes, never from a declared type. `width` and `height` are measured off
the written image. Re-encoding drops the metadata a camera wrote, a GPS position among it, and the
package's workerd specs assert that on a real JPEG.

## Keeping an image

```ts
import { R2ImageStore } from '@zeroxsolutions/media/r2';

const store = new R2ImageStore(env.IMAGE_BUCKET);
await store.put(`posts/${postId}/${photoId}`, { bytes, format });
const stored = await store.get(key); // { body, etag, size } or null
await store.copy(fromKey, toKey); // false when fromKey holds nothing
await store.delete(keys); // any number of keys, in batches of 1000
```

`put` writes `format` as the object's content type, and `copy` keeps the source's. The key is the
product's to derive.

## Hosting a video

```ts
import { UnconfiguredVideoHost, type IVideoHost } from '@zeroxsolutions/media';
import { CloudflareStreamVideoHost } from '@zeroxsolutions/media/cloudflare-stream';

const host: IVideoHost =
  accountId && apiToken
    ? new CloudflareStreamVideoHost(
        { accountId, apiToken, allowedOrigins: ['app.example.com'], signingKey, customerSubdomain },
        clock,
      )
    : new UnconfiguredVideoHost();
```

```ts
const { uploadUrl, videoUid } = await host.createUpload({
  access: 'signed', // or 'public': anyone holding the address may play it
  maxDurationSeconds: 60,
  maxBytes: 200 * 1024 * 1024,
  expiresAt,
  meta: { uploadId },
});

const signed = await host.playback(videoUid, { access: 'signed', expiresInSeconds: 3600 }); // has expiresAt
const open = await host.playback(otherUid, { access: 'public' }); // plain addresses, no expiry
```

`access` is the product's choice and has no default. Stream records it with the upload
(`requireSignedURLs`) and does not hand it back, so a product passes the same access to `playback`; an
address for the other one is refused when played. Signed playback signs a token locally and answers
when it stops working. Public playback is the video's plain address.

Uploads are direct uploads. Stream takes at most 200 MB in one, so a `maxBytes` above that is a
`RangeError` before any request, and below it the product checks the `bytes` a ready video reports.
Without `customerSubdomain`, `playback` raises `VideoHostUnavailable`; signed playback also needs
`signingKey`, and a worker that only deletes needs neither. `meta` is stored with the video as given. A
video Stream no longer holds inspects as `failed`, and deleting one succeeds.

## Refusals

| Class                     | What happened                                                        |
| ------------------------- | -------------------------------------------------------------------- |
| `ImageFormatNotAccepted`  | the bytes are a format outside `accept`, or have no pixel size (SVG) |
| `ImageDimensionsExceeded` | a side is over `maxSide`; carries `limit` and `length`               |
| `ImageEncodingFailed`     | the encoder failed for any other reason, an outage included          |
| `VideoHostUnavailable`    | no provider account, or no playback host or signing key for playback |
| `VideoHostFailed`         | a 5xx, a failed envelope, an unreadable answer, or no answer at all  |

Each extends `Error` directly and keeps a constant `message`. The provider's own error is in `cause`,
and its text can name what an upload held, so a caller logs the class and never `cause`.

## Fakes

```ts
import { ImageFormatNotAccepted } from '@zeroxsolutions/media';
import { FakeImageEncoder, FakeImageStore, FakeVideoHost, imageBytes } from '@zeroxsolutions/media/testing';

const encoder = new FakeImageEncoder();
await encoder.encode(imageBytes({ width: 4032, height: 3024 }), PHOTO); // 2048 x 1536
encoder.failNext(new ImageFormatNotAccepted()); // the next call throws it
```

`FakeImageEncoder` reads the size `imageBytes` wrote and fits it as the options say. It refuses nothing
on its own: whether a format or a side is refused is asserted here against the real binding, so a case
that needs a refusal queues one. `FakeImageStore` answers the same cases `R2ImageStore` does, and
`failNextPut` and `failNextDelete` fail one call each. `FakeVideoHost` mints `video-<n>` uids that
inspect `waiting` until `setState`, answers playback in the shape the access asks for, and
`failNext(method)` fails one call of that method.

## Building and testing

```sh
pnpm nx build @zeroxsolutions/media
pnpm nx test @zeroxsolutions/media
```

`test` runs two projects: node, and workerd with miniflare's offline Images binding and local R2. The
Stream live spec runs only with `VIDEO_HOST_ACCOUNT_ID` and `VIDEO_HOST_API_TOKEN` set.
