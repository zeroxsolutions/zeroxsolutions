# The image and video seams as one house library: `@zeroxsolutions/media`

Measured at zeroxsolutions `41230fe` and travel `6b62c923c` (origin/master), on 2026-10-20. Issue #62.

## Why

travel holds three copies of one image mechanism and one copy of a video mechanism, each inside a
context:

| travel context                  | ports                          | adapters                                                     |
| ------------------------------- | ------------------------------ | ------------------------------------------------------------ |
| banner, `lib/images/`           | `IImageEncoder`, `IImageStore` | Images binding (`cover` into a fixed box), R2                |
| community, `lib/photos/`        | `IPhotoEncoder`, `IPhotoStore` | Images binding (`scale-down` to a long edge), R2             |
| community, `lib/videos/`        | `IVideoHost`                   | Cloudflare Stream REST, an unconfigured host, a factory      |
| trip, `lib/adapters/photo-*.ts` | `IPhotoEncoder`, `IPhotoStore` | a third copy of community's, word for word but the constants |

The brief listed banner and community; trip's copy is the same code and migrates the same way.

The three encoders make the same binding calls and hold the same refusal-code table (9520 is a format
the binding does not read). They already differ where they should not. Banner wraps a binding failure
that carries no numeric code into its encoding-failed class, while community and trip rethrow it raw,
so the same outage answers 502 from one service and 500 from the other two.

What differs on purpose is each context's policy. Banner fills a 1600 x 600 box and crops, community
and trip scale the long edge to 2048 and refuse a side over 12000, and each names its own wire codes.
The mechanism moves to the house; each context keeps its policy and its wiring.

## One package, one subpath per provider

The owner chose one package for both seams, `@zeroxsolutions/media`. The image and video ports and
their refusal classes leave through its provider-free root; each provider leaves through its own
subpath.

| Subpath               | Folder                                                                  | Holds                                                                           |
| --------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `.`                   | `src/lib/image-encoder/`, `src/lib/image-store/`, `src/lib/video-host/` | the three ports, their types, their refusal classes, `UnconfiguredVideoHost`    |
| `./cloudflare-images` | `src/lib/cloudflare-images/`                                            | `CloudflareImageEncoder` over the Images binding                                |
| `./r2`                | `src/lib/r2/`                                                           | `R2ImageStore` over an R2 bucket                                                |
| `./cloudflare-stream` | `src/lib/cloudflare-stream/`                                            | `CloudflareStreamVideoHost`                                                     |
| `./testing`           | `src/lib/testing/`                                                      | `FakeImageEncoder`, `FakeImageStore`, `FakeVideoHost`, the `imageBytes` fixture |

The root imports no provider folder and no `./testing`, so a consumer that names a port or catches a
class loads no provider and installs none of a provider's peers. Banner and trip, which never host a
video, load the video port's types and two small classes through the root and nothing of Stream.

`./testing` is its own subpath because production code must not load it. It imports only the root's
folders, so a spec that imports it loads no provider.

`"sideEffects"` is `false`, because no shipped module runs anything at load.

Considered: one package per seam (`image`, `video`), as `mail` and `sms` are. It would keep a Stream
fix from versioning the package banner and trip pin. The owner's choice stands because the subpaths
already keep each provider's code and peers out of a consumer that does not import it, and one package
gives the three travel contexts one dependency and one release to follow for their media.

Considered: one `./cloudflare` subpath for the Images and R2 adapters, since banner, community and trip
each load both. One subpath per provider is the owner's call, and a consumer that stores without
encoding then loads no encoder.

## The image seam

### The encoder port

```ts
/** The formats an upload may be, as the bytes show them; the ones the Images binding reads, less SVG. */
export type ImageFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'image/avif';

/** The formats an encode may write. */
export type EncodedImageFormat = 'image/webp' | 'image/jpeg' | 'image/png';

/** How the image is fitted to a box: `cover` fills it and crops; `scale-down` fits inside it and never enlarges. */
export interface ImageResize {
  readonly fit: 'cover' | 'scale-down';
  readonly width: number;
  readonly height: number;
}

export interface EncodeImageOptions {
  /** The formats this caller takes, judged from the bytes, never from a declared type. */
  readonly accept: readonly ImageFormat[];
  /** The longest side, in pixels, the input may have. */
  readonly maxSide: number;
  readonly resize: ImageResize;
  readonly format: EncodedImageFormat;
}

export interface EncodedImage {
  readonly bytes: Uint8Array;
  readonly format: EncodedImageFormat;
  /** Measured off the written bytes, not computed from the input. */
  readonly width: number;
  readonly height: number;
}

export interface IImageEncoder {
  /**
   * @throws ImageFormatNotAccepted - the bytes are a format outside `accept`, or one with no pixel size (SVG)
   * @throws ImageDimensionsExceeded - a side of the input is over `maxSide`
   * @throws ImageEncodingFailed - any other failure, the provider's error as `cause`
   */
  encode(bytes: Uint8Array, options: EncodeImageOptions): Promise<EncodedImage>;
}
```

Every option is the caller's policy, so each is required and none has a default; the package exports
no constant to pass either. The options go with each call rather than to the adapter's constructor, so
the handler that owns the policy states it where it encodes, a fake sees the same options the real
adapter does, and one encoder serves two policies in one service.

Banner reads only `bytes`. Measuring the output costs it one more binding call per upload, and
returning one shape keeps the port single.

Re-encoding is what drops the camera's metadata, a GPS position among it. The workerd spec asserts
that on a real JPEG, because a consumer's privacy rests on it.

### The encoder's refusal classes

Named for what happened, provider-free, each a plain `Error` subclass with a constant message:

| Class                     | Fields            | Raised when                                                         |
| ------------------------- | ----------------- | ------------------------------------------------------------------- |
| `ImageFormatNotAccepted`  | none              | the bytes are not one of `accept`, or have no pixel size            |
| `ImageDimensionsExceeded` | `limit`, `length` | a side is over `maxSide`; `length` is that side                     |
| `ImageEncodingFailed`     | none              | anything else; the provider's error is `cause`, for a debugger only |

The code-to-class table (9520 to `ImageFormatNotAccepted`) stays in `src/lib/cloudflare-images/`. Any other
code, and a failure carrying no numeric code, becomes `ImageEncodingFailed`: banner's behaviour, which
the port's contract promises. For community and trip this turns today's raw rethrow (a 500) into the
502 their error maps already give `PhotoEncodingFailed`.

### The store port

```ts
export interface StoredImage {
  readonly body: ReadableStream<Uint8Array>;
  /** Quoted, ready for an `ETag` header. */
  readonly etag: string;
  readonly size: number;
}

export interface IImageStore {
  /** Writes the bytes with `format` as the object's content type. */
  put(key: string, image: Pick<EncodedImage, 'bytes' | 'format'>): Promise<void>;
  /** Null when no object carries the key. */
  get(key: string): Promise<StoredImage | null>;
  /** Writes `fromKey`'s object under `toKey` too, content type kept; false, writing nothing, when `fromKey` holds none. */
  copy(fromKey: string, toKey: string): Promise<boolean>;
  /** A key holding nothing is not a failure; an empty list makes no call. */
  delete(keys: readonly string[]): Promise<void>;
}
```

`put` takes the encoder's own answer, so the content type written is the format the encoder wrote,
where today's adapters hard-code `image/webp`. `copy` is banner's (duplicating a banner); community and
trip never call it. The key layout (`banners/<id>/<imageId>.webp`, `posts/<id>/<photoId>.webp`) is each
context's and stays there. The store raises no class of its own, and a bucket failure rejects with the
binding's error, as today.

### The image adapters

```ts
// ./cloudflare-images
export class CloudflareImageEncoder implements IImageEncoder {
  constructor(binding: ImagesBinding);
}
// ./r2
export class R2ImageStore implements IImageStore {
  constructor(bucket: R2Bucket);
}
```

Plain classes over a binding the consumer passes in, like `CloudflareMailSender`: no container, no
token, nothing read from `env`. A consumer registers them with a factory over its own binding token.

`encode`: `info` on the bytes, refuse on format or size, `input().transform({ fit, width, height })
.output({ format })`, then `info` on the output for its size. Each binding call takes a fresh stream,
because a stream reads once. `R2ImageStore.copy` streams the source body into the new key with the
source's `httpMetadata`, never buffering it whole, because R2's binding has no server-side copy. `delete` sends
the keys in batches of 1000, the most one R2 delete takes; travel's six never needed it, a sweep
will.

## The video seam

### The port

```ts
export interface VideoInspection {
  /** `waiting`: an upload URL nobody has sent a file to yet. A video the provider no longer holds reads `failed`. */
  readonly state: 'waiting' | 'processing' | 'ready' | 'failed';
  /** Null until the provider has read the file. */
  readonly durationSeconds: number | null;
  readonly bytes: number | null;
}

/** Who may play a video: anyone holding its address, or only a reader handed a signed one. */
export type VideoAccess = 'signed' | 'public';

/** A signed address works until `expiresAt`; a public one has no expiry to report. */
export type VideoPlayback =
  | { readonly access: 'signed'; readonly manifestUrl: string; readonly posterUrl: string; readonly expiresAt: Date }
  | { readonly access: 'public'; readonly manifestUrl: string; readonly posterUrl: string };

export type VideoPlaybackOptions =
  | { readonly access: 'signed'; readonly expiresInSeconds: number }
  | { readonly access: 'public' };

export interface CreateVideoUploadOptions {
  readonly maxDurationSeconds: number;
  readonly maxBytes: number;
  readonly expiresAt: Date;
  /** Whether playing the video will need a signed address. */
  readonly access: VideoAccess;
  /** The caller's own labels, stored with the video and read back by nothing here. */
  readonly meta: Readonly<Record<string, string>>;
}

export interface IVideoHost {
  createUpload(options: CreateVideoUploadOptions): Promise<{ uploadUrl: string; videoUid: string }>;
  inspect(videoUid: string): Promise<VideoInspection>;
  /** `options.access` is the one the video was uploaded with; the host keeps no record of it. */
  playback(videoUid: string, options: VideoPlaybackOptions): Promise<VideoPlayback>;
  /** A video the provider no longer holds is not a failure. */
  delete(videoUids: readonly string[]): Promise<void>;
}
```

`meta` was `{ accountId: string; uploadId: VideoUploadId }`, community's own ids; it becomes the
caller's map, so community passes the same two keys.

`access` is the caller's policy, so it is required with no default (the owner's ruling, below). A
public video's playback is its plain address with no token, and the answer carries no expiry, because
nothing about it expires. A signed video's playback is asked for with the seconds it lives and answers
the instant it stops working. The two shapes are a union on `access`, so an expiry on a public address
cannot be written. The host stores the access with the video but does not read it back, so the caller
passes the access it uploaded with; an address for the other access is one the provider refuses when
played.

`UnconfiguredVideoHost`, whose every call raises `VideoHostUnavailable`, names no provider, so it
leaves through the root. It is what a deploy holding no provider account runs. Choosing between it and
Stream from a deploy's settings is wiring, so travel's `createVideoHost` stays in community.

### Refusal classes

`VideoHostUnavailable` (no provider account, or no signing key for playback) and `VideoHostFailed` (a
5xx, an envelope reporting failure, an answer the adapter cannot read, a request that never landed, a
signing key it cannot read). Both carry the provider's answer as `cause`, except a signing-key failure,
whose cause is a fixed message because a parse error can quote the key.

### `CloudflareStreamVideoHost`, `./cloudflare-stream`

```ts
export interface CloudflareStreamOptions {
  readonly accountId: string;
  readonly apiToken: string;
  /** Hostnames a player may embed from. */
  readonly allowedOrigins: readonly string[];
  /** The signing key as Stream's keys endpoint hands it back, a base64 JWK. Absent: playback is unavailable. */
  readonly signingKey?: string;
  /** The playback hostname, or an origin written whole. Absent: playback is unavailable. */
  readonly customerSubdomain?: string;
  /** Stream's API base, Cloudflare's own by default; a suite points it at a fake. */
  readonly apiBase?: string;
}

export class CloudflareStreamVideoHost implements IVideoHost {
  constructor(options: CloudflareStreamOptions, clock: IClock, fetcher?: typeof fetch);
}
```

This is travel's adapter, moved. It asks for a basic direct upload with `requireSignedURLs` set from
`access`. A
`maxBytes` over Stream's 200 MB basic-upload cap is a `RangeError` before any request, because the
caller asked for what that upload kind cannot hold. Below that cap nothing holds an upload to `maxBytes`, so the
port says the caller checks `VideoInspection.bytes` once the video is ready. It signs playback tokens locally with RS256 and
imports the key once per host. Public playback is `<origin>/<uid>/manifest/video.m3u8` and
`<origin>/<uid>/thumbnails/thumbnail.jpg` with no signing key needed and no request made. Without
`customerSubdomain` either kind raises `VideoHostUnavailable`, and signed playback also needs
`signingKey`. A 404 reads `failed` on `inspect` and succeeds on `delete`. `apiBase` keeps a default because it is the
provider's address, not a fact the consumer holds. The default `fetcher` calls the global `fetch` as a
plain function, because workerd refuses one called with a receiver.

`IClock` is `@zeroxsolutions/cosmic`'s port, imported as a type.

## Fakes and fixtures, `./testing`

- `imageBytes({ format?, width?, height? })` writes the format's real opening signature, then the size as
  JSON. A decoder cannot read it; the fakes and a magic-byte check can. Defaults: a 4032 x 3024 JPEG,
  what a phone takes, so a case names only what it is about. `readImageBytes(bytes)` reads it back, or
  null.
- `FakeImageEncoder` applies `resize` to the size `imageBytes` wrote and answers
  `imageBytes({ format, width, height })` of the result. It records each call's bytes and options.
  `failNext(error = new ImageEncodingFailed())` makes the next call throw, one per call queued. It refuses
  nothing on its own. `accept`, `maxSide` and the binding's reading are asserted against the real
  binding in this package's workerd specs, and a fake that refused would assert them where nothing
  enforces them. Bytes `imageBytes` did not write throw a plain `Error` naming the case's mistake.
- `FakeImageStore` keeps objects in a map with a content-hash ETag, records every key deleted, and
  `failNextPut()` / `failNextDelete()` make one call reject.
- `FakeVideoHost`, travel's: uploads mint `video-<n>` uids that inspect `waiting` until `setState`,
  playback answers addresses naming the uid in the shape the access asked for, and `failNext(method)` fails one call of that method with
  `VideoHostFailed`, one per call queued. It records uploads, inspections and deletions.

The fakes are open classes. A consumer needing more extends one, so banner's transaction probe and trip's
held `put` stay in those contexts as subclasses.

## Tests

- Node (`*.spec.ts`): the image adapters' code paths a real binding cannot be made to produce on
  request, a binding error with no numeric code above all, over a binding object built in the spec; the
  Stream adapter over a recording `fetch` (travel's cases, `meta` as a map); the unconfigured host; the
  fakes and the fixture.
- workerd (`*.workerd.spec.ts`), a second vitest project through `@cloudflare/vitest-plugin`, as
  `realtime` runs its Durable Object, with miniflare's own offline Images binding and local R2. The
  encoder: a JPEG with GPS EXIF comes back as WebP with neither the EXIF marker nor the coordinate bytes;
  `scale-down` scales a 3000 x 1 PNG to the long edge and keeps the ratio; `cover` answers exactly the
  box; each `EncodedImageFormat` is written; SVG and a format outside `accept` (GIF, refused and then
  taken when accepted) raise `ImageFormatNotAccepted`; TIFF raises it through code 9520; a 12001 x 1 PNG
  against `maxSide` 12000 raises `ImageDimensionsExceeded { limit: 12000, length: 12001 }`; a PDF header
  raises `ImageEncodingFailed` with the binding's 9523 as `cause`. The store: put then get round-trips
  bytes, size and a quoted ETag, and writes the format as content type; get of a missing key is null;
  copy keeps bytes and content type and leaves the source; copy from a missing key is false and writes
  nothing; delete of an empty list, and of a missing key beside a present one, both resolve; delete
  of 1001 keys removes all of them.
- The store cases that read no R2 metadata run against `FakeImageStore` in node too, so the
  fake answers what the bucket does.
- `cloudflare-stream/video-host.live.spec.ts`, skipped unless `VIDEO_HOST_ACCOUNT_ID` and
  `VIDEO_HOST_API_TOKEN` are set, as sms's Twilio live spec: issues an upload, reads it `waiting`,
  deletes it, reads it `failed`. CI sets neither.

Real image fixtures are travel's measured ones, held as base64 in a `*.testing.ts` beside the workerd
specs, plus a 1 x 1 GIF.

## Dependencies

- `tslib`, as every package.
- `@cloudflare/workers-types`: an optional peer (`^5.0.0`) and a development dependency at `mail`'s and
  `realtime`'s pin, as `mail` declares it; `./cloudflare-images` and `./r2` name the binding types.
- `zod`: an optional peer (`^4.3.6`, `typeid`'s range), imported by `./cloudflare-stream` alone, as `typeid` declares its
  `./zod` peer.
- `@zeroxsolutions/cosmic`: an optional peer (`workspace:^`) for the `IClock` type `./cloudflare-stream` names, as
  `routing` declares `query`.
- `@cloudflare/vitest-plugin`: a development dependency at `realtime`'s pin.

`zod` and `cosmic` go on `knip.jsonc`'s ignore list for this package with the reason, as those two
precedents do.

## Creating the package

One `nx g @nx/js:library` run, dry-run first, with every target-deciding flag passed; the plan names
them and checks the targets the project got. Its manifest is then given `mail`'s published fields
(`files`, `exports`, `sideEffects`, `lint-deps`). The generator's version stays, and the release derives the
next one from the tags.

## The travel migration (a later PR, after this one is merged and released)

| travel                            | goes                                                                                                                                            | stays                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| banner `lib/images/`              | `image-encoder.ts`, `image-store.ts`, `ImageUnsupported`, `ImageEncodingFailed`, `images.testing.ts`, `real-images.testing.ts`; `imageFormatOf` | `imageKey`, `ImageTooLarge`, `ImageNotFound`, a size check before encoding |
| banner `lib/adapters/`            | `images-image-encoder*`, `r2-image-store*`                                                                                                      | registrations of the library's classes over its binding tokens             |
| community `lib/photos/`           | ports, classes, `photos.testing.ts`, `bindings.testing.ts`, `real-photos.testing.ts`                                                            | `photoKey`                                                                 |
| community `lib/videos/`           | `video-host.ts`, `errors.ts`, `videos.testing*`                                                                                                 | `video-signer.ts`                                                          |
| community `lib/adapters/`         | photo and video adapters but the factory                                                                                                        | `video-host-factory.ts`, importing from the library                        |
| trip `lib/adapters/`              | `photo-encoder.ts`, `photo-store.ts`, `images-photo-encoder*`, `r2-photo-store*`, `real-photos.testing.ts`                                      | registrations                                                              |
| trip `lib/domain/errors/index.ts` | the re-export of the three photo classes                                                                                                        |                                                                            |

Each context's handler passes its own constants as `EncodeImageOptions` (banner `{ fit: 'cover', width:
IMAGE_WIDTH, height: IMAGE_HEIGHT }`; community and trip `{ fit: 'scale-down' }` on their long edge,
with their `MAX_SIDE` and accepted formats).

Each error map imports the library's classes and keeps its own status and wire code, so no client and
no gateway translator sees a change. Banner maps `ImageFormatNotAccepted` to
`banner.image.unsupported`, community and trip map it to their `photo.format_not_accepted`. The map's
file is wherever it sits when the PR lands (another session is moving each to
`entrypoints/<work>/errors/error-map.ts`). Each error map's completeness spec reads its own barrels, so
it adds the library classes the map names.

Banner's binding specs, and with them its workerd vitest project, go, because the library's workerd specs now
hold what they asserted. Community and trip keep theirs only if a spec other than these reaches a
binding.

## Open choices, with the recommendation taken

1. **Banner's `maxSide`.** Banner never bounded a side; an input past the binding's own limit fails as
   `ImageEncodingFailed`, a 502 that tells a client to retry. Recommended: banner states 12000 as community
   and trip do, and maps `ImageDimensionsExceeded` to a 422 `banner.image.dimensions_exceeded` with the
   api gateway's translator. The alternative, `Number.POSITIVE_INFINITY`, keeps today's answer exactly.
2. **Banner's magic-byte check.** Recommended: drop it and let the encoder refuse the format, so banner
   states its accepted list once. Kept, it needs `imageBytes`'s signatures, which the fixture writes.
3. **Community's binding fakes** (`FakeImagesBinding`, `InMemoryR2Bucket`), which let its route specs
   run the real adapters. Recommended: its route specs take the library's port fakes, as banner's and
   trip's already do; the adapters' behaviour is the library's to assert.
4. **The Stream adapter's `requireSignedURLs`.** The owner ruled it is not fixed: whether playing a video
   needs a signed address is the consumer's policy, so the port states it as `access: 'signed' | 'public'`
   on every upload and every playback, required, and the adapter maps it to `requireSignedURLs`
   (issue #66). The port's expiry stays honest because only a signed playback carries one. Community
   passes `'signed'`, its behaviour today.

## Not in this change

- Any travel file. The migration PR follows the release.
- The release. The owner merges, then the release derives the version.
- A store refusal class. No consumer maps a bucket failure today.
