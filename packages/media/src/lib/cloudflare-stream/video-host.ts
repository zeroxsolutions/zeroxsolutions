/**
 * The video host over Cloudflare Stream's REST API, called through `fetch`, its playback tokens signed here
 * with the account's signing key rather than asked for one request at a time. Every failure leaves this file
 * as `VideoHostFailed`, the provider's answer kept as its cause.
 */
import type { IClock } from '@zeroxsolutions/cosmic';
import { z } from 'zod';
import { VideoHostFailed, VideoHostUnavailable } from '../video-host/errors.js';
import type {
  CreateVideoUploadOptions,
  IVideoHost,
  VideoInspection,
  VideoPlayback,
  VideoPlaybackOptions,
} from '../video-host/port.js';

/** Stream's API base, which a suite replaces with a fake's address. */
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4';

/** The largest file a basic direct upload takes (Stream's direct creator uploads guide). */
const BASIC_UPLOAD_MAX_BYTES = 200 * 1024 * 1024;

export interface CloudflareStreamOptions {
  readonly accountId: string;
  readonly apiToken: string;
  /** Hostnames a player may embed from. */
  readonly allowedOrigins: readonly string[];
  /** The signing key as Stream's keys endpoint hands it back: a JWK, base64 encoded. Absent, playback is unavailable. */
  readonly signingKey?: string;
  /** The playback hostname, or an origin written whole. Absent, playback is unavailable. */
  readonly customerSubdomain?: string;
  /** Stream's API base; Cloudflare's own when absent. */
  readonly apiBase?: string;
}

/** Every answer Stream gives sits in this envelope. */
const envelopeSchema = z.object({ success: z.boolean(), result: z.unknown() });

const uploadSchema = z.object({ uid: z.string().min(1), uploadURL: z.url() });

const videoSchema = z.object({
  status: z.object({ state: z.string() }),
  duration: z.number(),
  size: z.number().nullable().optional(),
});

/** The provider's states, onto the port's. A live input's state never reaches a direct upload. */
const STATES: Record<string, VideoInspection['state']> = {
  pendingupload: 'waiting',
  downloading: 'processing',
  queued: 'processing',
  inprogress: 'processing',
  ready: 'ready',
  error: 'failed',
};

const signingJwkSchema = z.looseObject({
  kid: z.string().min(1),
  kty: z.literal('RSA'),
});

function base64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  let binary = '';
  for (const byte of raw) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Backs the video host port with Cloudflare Stream. */
export class CloudflareStreamVideoHost implements IVideoHost {
  private signing: Promise<{ key: CryptoKey; kid: string }> | undefined;

  constructor(
    private readonly config: CloudflareStreamOptions,
    private readonly clock: IClock,
    // Wrapped, because `this.fetcher(...)` calls it with this host as its receiver, which workerd's fetch refuses.
    private readonly fetcher: typeof fetch = (input, init): Promise<Response> => fetch(input, init),
  ) {}

  async createUpload(options: CreateVideoUploadOptions): Promise<{ uploadUrl: string; videoUid: string }> {
    // A basic upload has no byte cap of its own to set: it takes 200 MB at most, so a larger cap is a caller asking
    // for what this upload kind cannot hold.
    if (options.maxBytes > BASIC_UPLOAD_MAX_BYTES) throw new RangeError('a basic direct upload takes at most 200 MB');
    const result = await this.call('POST', '/stream/direct_upload', {
      maxDurationSeconds: options.maxDurationSeconds,
      expiry: options.expiresAt.toISOString(),
      requireSignedURLs: options.access === 'signed',
      allowedOrigins: [...this.config.allowedOrigins],
      meta: options.meta,
    });
    const parsed = uploadSchema.safeParse(result);
    if (!parsed.success) throw new VideoHostFailed({ cause: parsed.error });
    return { uploadUrl: parsed.data.uploadURL, videoUid: parsed.data.uid };
  }

  async inspect(videoUid: string): Promise<VideoInspection> {
    const result = await this.call('GET', `/stream/${encodeURIComponent(videoUid)}`, undefined, { missing: null });
    if (result === null) return { state: 'failed', durationSeconds: null, bytes: null };
    const parsed = videoSchema.safeParse(result);
    if (!parsed.success) throw new VideoHostFailed({ cause: parsed.error });
    const { status, duration, size } = parsed.data;
    return {
      state: STATES[status.state] ?? 'processing',
      // -1 is the provider's "not known yet".
      durationSeconds: duration < 0 ? null : duration,
      bytes: size ?? null,
    };
  }

  async delete(videoUids: readonly string[]): Promise<void> {
    for (const videoUid of videoUids) {
      await this.call('DELETE', `/stream/${encodeURIComponent(videoUid)}`, undefined, { missing: null });
    }
  }

  async playback(videoUid: string, options: VideoPlaybackOptions): Promise<VideoPlayback> {
    const { signingKey, customerSubdomain } = this.config;
    if (customerSubdomain === undefined) throw new VideoHostUnavailable();
    const origin = /^https?:\/\//.test(customerSubdomain) ? customerSubdomain : `https://${customerSubdomain}`;
    if (options.access === 'public') {
      return {
        access: 'public',
        manifestUrl: `${origin}/${videoUid}/manifest/video.m3u8`,
        posterUrl: `${origin}/${videoUid}/thumbnails/thumbnail.jpg`,
      };
    }
    if (signingKey === undefined) throw new VideoHostUnavailable();
    const { key, kid } = await this.signingKeyOf(signingKey);
    const exp = Math.floor(this.clock.now().getTime() / 1000) + options.expiresInSeconds;
    // No `downloadable` claim: downloads stay off. No `nbf`: a token is good from the moment it is signed.
    const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', kid }))}.${base64url(JSON.stringify({ sub: videoUid, kid, exp }))}`;
    const signature = new Uint8Array(
      await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)),
    );
    const token = `${unsigned}.${base64url(signature)}`;
    return {
      access: 'signed',
      manifestUrl: `${origin}/${token}/manifest/video.m3u8`,
      posterUrl: `${origin}/${token}/thumbnails/thumbnail.jpg`,
      expiresAt: new Date(exp * 1000),
    };
  }

  /**
   * The signing key, decoded and imported on first use and held for this host's life.
   * Every failure here is a fixed-message `VideoHostFailed`: the original error is dropped because a parse
   * error can quote the key's own text.
   */
  private signingKeyOf(encoded: string): Promise<{ key: CryptoKey; kid: string }> {
    this.signing ??= (async (): Promise<{ key: CryptoKey; kid: string }> => {
      try {
        const jwk = signingJwkSchema.parse(JSON.parse(atob(encoded)));
        const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, [
          'sign',
        ]);
        return { key, kid: jwk.kid };
      } catch {
        throw new VideoHostFailed({ cause: new Error('the signing key could not be read') });
      }
    })();
    return this.signing;
  }

  /**
   * One call under the account, its envelope read. `missing` is what a 404 answers in place of a failure, for the
   * reads and deletes where a video the provider no longer holds is an answer.
   */
  private async call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
    options: { missing?: null } = {},
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher(
        `${this.config.apiBase ?? CLOUDFLARE_API_BASE}/accounts/${encodeURIComponent(this.config.accountId)}${path}`,
        {
          method,
          headers: {
            authorization: `Bearer ${this.config.apiToken}`,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        },
      );
    } catch (error) {
      throw new VideoHostFailed({ cause: error });
    }
    if (response.status === 404 && 'missing' in options) return options.missing;
    let parsed: z.infer<typeof envelopeSchema>;
    try {
      parsed = envelopeSchema.parse(await response.json());
    } catch (error) {
      throw new VideoHostFailed({ cause: error });
    }
    if (!response.ok || !parsed.success) throw new VideoHostFailed({ cause: parsed });
    return parsed.result;
  }
}
