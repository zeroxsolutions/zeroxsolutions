import { generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { VideoHostFailed, VideoHostUnavailable } from '../video-host/errors.js';
import { CloudflareStreamVideoHost, type CloudflareStreamOptions } from './video-host.js';

/** The instant the fixed clock answers. */
const NOW = new Date('2026-09-13T07:00:00.000Z');

const API = 'https://api.stream.test/client/v4';

/** An RSA key the way Stream's keys endpoint hands one back: a JWK, base64 encoded, with its `kid`. */
function signingKey(): {
  encoded: string;
  publicKey: ReturnType<typeof createPublicKey>;
} {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = {
    ...privateKey.export({ format: 'jwk' }),
    kid: 'key-1',
    alg: 'RS256',
  };
  return {
    encoded: Buffer.from(JSON.stringify(jwk)).toString('base64'),
    publicKey,
  };
}

interface Recorded {
  method: string;
  url: string;
  authorization: string | null;
  body: unknown;
}

/** A fetch answering each request with the next of `answers`, recording what it was sent. */
function recordingFetch(...answers: Response[]): {
  fetcher: typeof fetch;
  requests: Recorded[];
} {
  const requests: Recorded[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const text = await request.text();
    requests.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.get('authorization'),
      body: text === '' ? null : JSON.parse(text),
    });
    const answer = answers.shift();
    if (!answer) throw new Error('the adapter made a request the case did not answer');
    return answer;
  }) as typeof fetch;
  return { fetcher, requests };
}

function envelope(result: unknown, status = 200): Response {
  return Response.json({ success: status < 400, errors: [], messages: [], result }, { status });
}

const CONFIG: CloudflareStreamOptions = {
  apiBase: API,
  accountId: 'acc-1',
  apiToken: 'token-1',
  allowedOrigins: ['app.example.com'],
  customerSubdomain: 'customer-abc.cloudflarestream.com',
};

const clock = { now: (): Date => NOW };

describe('the Cloudflare Stream video host', () => {
  it('posts to the Cloudflare API when no base is given', async () => {
    const { fetcher, requests } = recordingFetch(
      envelope({ uid: 'uid-1', uploadURL: 'https://upload.videodelivery.net/x' }),
    );
    const { apiBase: _apiBase, ...withoutBase } = CONFIG;

    await new CloudflareStreamVideoHost(withoutBase, clock, fetcher).createUpload({
      maxDurationSeconds: 60,
      access: 'signed',
      maxBytes: 200 * 1024 * 1024,
      expiresAt: NOW,
      meta: { uploadId: 'upload-1' },
    });

    expect(requests[0]?.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc-1/stream/direct_upload');
  });

  it('asks for a direct upload held to a minute, signed playback and the app origin', async () => {
    const { fetcher, requests } = recordingFetch(
      envelope({
        uid: 'uid-1',
        uploadURL: 'https://upload.videodelivery.net/x',
      }),
    );
    const host = new CloudflareStreamVideoHost(CONFIG, clock, fetcher);
    const expiresAt = new Date(NOW.getTime() + 30 * 60 * 1000);

    const upload = await host.createUpload({
      maxDurationSeconds: 60,
      access: 'signed',
      maxBytes: 200 * 1024 * 1024,
      expiresAt,
      meta: { accountId: 'account-1', uploadId: 'upload-1' },
    });

    expect(upload).toEqual({
      uploadUrl: 'https://upload.videodelivery.net/x',
      videoUid: 'uid-1',
    });
    expect(requests).toEqual([
      {
        method: 'POST',
        url: `${API}/accounts/acc-1/stream/direct_upload`,
        authorization: 'Bearer token-1',
        body: {
          maxDurationSeconds: 60,
          expiry: expiresAt.toISOString(),
          requireSignedURLs: true,
          allowedOrigins: ['app.example.com'],
          meta: { accountId: 'account-1', uploadId: 'upload-1' },
        },
      },
    ]);
  });

  it('calls the global fetch as a plain function when handed none, as workerd requires', async () => {
    // workerd refuses a fetch called with any receiver but the global scope: "Illegal invocation".
    const fetcher = vi.fn<typeof fetch>(function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(envelope({ uid: 'uid-1', uploadURL: 'https://upload.videodelivery.net/x' }));
    });
    vi.stubGlobal('fetch', fetcher);
    try {
      const upload = await new CloudflareStreamVideoHost(CONFIG, clock).createUpload({
        maxDurationSeconds: 60,
        access: 'signed',
        maxBytes: 200 * 1024 * 1024,
        expiresAt: new Date(NOW.getTime() + 30 * 60 * 1000),
        meta: { accountId: 'account-1', uploadId: 'upload-1' },
      });

      expect(upload.videoUid).toBe('uid-1');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refuses a byte cap past what a basic upload takes, before any request', async () => {
    const { fetcher, requests } = recordingFetch();
    const host = new CloudflareStreamVideoHost(CONFIG, clock, fetcher);

    await expect(
      host.createUpload({
        maxDurationSeconds: 60,
        access: 'signed',
        maxBytes: 201 * 1024 * 1024,
        expiresAt: NOW,
        meta: { accountId: 'a', uploadId: 'upload-1' },
      }),
    ).rejects.toThrow(RangeError);
    expect(requests).toEqual([]);
  });

  it.each([
    ['pendingupload', -1, 'waiting', null],
    ['downloading', -1, 'processing', null],
    ['queued', -1, 'processing', null],
    ['inprogress', 41.2, 'processing', 41.2],
    ['ready', 42, 'ready', 42],
    ['error', -1, 'failed', null],
  ])('reads %s as %s', async (provider, duration, state, durationSeconds) => {
    const { fetcher } = recordingFetch(
      envelope({
        uid: 'uid-1',
        status: { state: provider },
        duration,
        size: 1000,
      }),
    );

    expect(await new CloudflareStreamVideoHost(CONFIG, clock, fetcher).inspect('uid-1')).toEqual({
      state,
      durationSeconds,
      bytes: 1000,
    });
  });

  it('reads a video the provider no longer holds as failed', async () => {
    const { fetcher } = recordingFetch(envelope(null, 404));
    expect(await new CloudflareStreamVideoHost(CONFIG, clock, fetcher).inspect('uid-1')).toEqual({
      state: 'failed',
      durationSeconds: null,
      bytes: null,
    });
  });

  it('deletes each uid, a missing one included', async () => {
    const { fetcher, requests } = recordingFetch(envelope(null), envelope(null, 404));

    await new CloudflareStreamVideoHost(CONFIG, clock, fetcher).delete(['uid-1', 'uid-2']);

    expect(requests.map((request) => [request.method, request.url])).toEqual([
      ['DELETE', `${API}/accounts/acc-1/stream/uid-1`],
      ['DELETE', `${API}/accounts/acc-1/stream/uid-2`],
    ]);
  });

  it.each([
    ['a 5xx', (): Response => envelope(null, 503)],
    [
      'an envelope reporting failure',
      (): Response =>
        Response.json({
          success: false,
          errors: [{ code: 10000 }],
          result: null,
        }),
    ],
    ['an answer it cannot read', (): Response => new Response('<html>', { status: 200 })],
  ])('raises VideoHostFailed for %s', async (_label, answer) => {
    const { fetcher } = recordingFetch(answer());
    await expect(new CloudflareStreamVideoHost(CONFIG, clock, fetcher).inspect('uid-1')).rejects.toBeInstanceOf(
      VideoHostFailed,
    );
  });

  it('raises VideoHostFailed when the request never lands', async () => {
    const fetcher = (async () => {
      throw new TypeError('network down');
    }) as typeof fetch;
    await expect(new CloudflareStreamVideoHost(CONFIG, clock, fetcher).delete(['uid-1'])).rejects.toBeInstanceOf(
      VideoHostFailed,
    );
  });

  it('asks for an upload anyone may play when the caller says public', async () => {
    const { fetcher, requests } = recordingFetch(
      envelope({ uid: 'uid-1', uploadURL: 'https://upload.videodelivery.net/x' }),
    );

    await new CloudflareStreamVideoHost(CONFIG, clock, fetcher).createUpload({
      maxDurationSeconds: 60,
      access: 'public',
      maxBytes: 200 * 1024 * 1024,
      expiresAt: NOW,
      meta: { uploadId: 'upload-1' },
    });

    expect(requests[0]?.body).toMatchObject({ requireSignedURLs: false });
  });

  it('answers a public video by its plain addresses, with no token, no expiry and no request', async () => {
    const { fetcher, requests } = recordingFetch();
    const host = new CloudflareStreamVideoHost(CONFIG, clock, fetcher);

    expect(await host.playback('uid-1', { access: 'public' })).toEqual({
      access: 'public',
      manifestUrl: 'https://customer-abc.cloudflarestream.com/uid-1/manifest/video.m3u8',
      posterUrl: 'https://customer-abc.cloudflarestream.com/uid-1/thumbnails/thumbnail.jpg',
    });
    expect(requests).toEqual([]);
  });

  it('answers unavailable for public playback with no playback host', async () => {
    const { customerSubdomain: _customerSubdomain, ...withoutHost } = CONFIG;
    const host = new CloudflareStreamVideoHost(withoutHost, clock, recordingFetch().fetcher);

    await expect(host.playback('uid-1', { access: 'public' })).rejects.toBeInstanceOf(VideoHostUnavailable);
  });

  it('signs a playback token locally with RS256, the key id, the uid and the expiry, and builds both addresses', async () => {
    const { encoded, publicKey } = signingKey();
    const { fetcher, requests } = recordingFetch();
    const host = new CloudflareStreamVideoHost({ ...CONFIG, signingKey: encoded }, clock, fetcher);

    const playback = await host.playback('uid-1', { access: 'signed', expiresInSeconds: 3600 });

    expect(requests).toEqual([]);
    const match = /^https:\/\/customer-abc\.cloudflarestream\.com\/([^/]+)\/manifest\/video\.m3u8$/.exec(
      playback.manifestUrl,
    );
    expect(match).not.toBeNull();
    const token = match?.[1] ?? '';
    expect(playback.posterUrl).toBe(`https://customer-abc.cloudflarestream.com/${token}/thumbnails/thumbnail.jpg`);
    expect(playback).toMatchObject({ access: 'signed', expiresAt: new Date(NOW.getTime() + 3600 * 1000) });

    const [header, payload, signature] = token.split('.');
    expect(JSON.parse(Buffer.from(header ?? '', 'base64url').toString())).toEqual({ alg: 'RS256', kid: 'key-1' });
    expect(JSON.parse(Buffer.from(payload ?? '', 'base64url').toString())).toEqual({
      sub: 'uid-1',
      kid: 'key-1',
      exp: Math.floor(NOW.getTime() / 1000) + 3600,
    });
    expect(
      verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature ?? '', 'base64url')),
    ).toBe(true);
  });

  it('uses a playback origin written whole, as the e2e suites set it', async () => {
    const { encoded } = signingKey();
    const host = new CloudflareStreamVideoHost(
      {
        ...CONFIG,
        signingKey: encoded,
        customerSubdomain: 'http://127.0.0.1:9999',
      },
      clock,
      recordingFetch().fetcher,
    );

    expect((await host.playback('uid-1', { access: 'signed', expiresInSeconds: 60 })).manifestUrl).toMatch(
      /^http:\/\/127\.0\.0\.1:9999\/[^/]+\/manifest\/video\.m3u8$/,
    );
  });

  it('raises VideoHostFailed for a malformed signing key, quoting none of it', async () => {
    const garbage = btoa('{"kid": "key-1", SECRET-KEY-MATERIAL');
    const host = new CloudflareStreamVideoHost({ ...CONFIG, signingKey: garbage }, clock, recordingFetch().fetcher);

    const error = await host
      .playback('uid-1', { access: 'signed', expiresInSeconds: 60 })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(VideoHostFailed);
    const chain = [error, (error as Error).cause].map((link) => (link instanceof Error ? link.message : ''));
    for (const message of chain) expect(message).not.toContain('SECRET-KEY-MATERIAL');
  });

  it('raises VideoHostFailed for a key that is not base64 or not an RSA key', async () => {
    const notRsa = Buffer.from(JSON.stringify({ kty: 'oct', kid: 'k', k: 'AAAA' })).toString('base64');
    for (const signingKey of ['!!not base64!!', notRsa]) {
      const host = new CloudflareStreamVideoHost({ ...CONFIG, signingKey }, clock, recordingFetch().fetcher);
      await expect(host.playback('uid-1', { access: 'signed', expiresInSeconds: 60 })).rejects.toBeInstanceOf(
        VideoHostFailed,
      );
    }
  });

  it('answers unavailable when playback has no signing key', async () => {
    const host = new CloudflareStreamVideoHost(CONFIG, clock, recordingFetch().fetcher);
    await expect(host.playback('uid-1', { access: 'signed', expiresInSeconds: 60 })).rejects.toBeInstanceOf(
      VideoHostUnavailable,
    );
  });

  it('imports the signing key once per host, however many playbacks it signs', async () => {
    const { encoded } = signingKey();
    const host = new CloudflareStreamVideoHost({ ...CONFIG, signingKey: encoded }, clock, recordingFetch().fetcher);
    const imported = vi.spyOn(crypto.subtle, 'importKey');

    await host.playback('uid-1', { access: 'signed', expiresInSeconds: 60 });
    await host.playback('uid-2', { access: 'signed', expiresInSeconds: 60 });

    expect(imported).toHaveBeenCalledTimes(1);
    imported.mockRestore();
  });
});
