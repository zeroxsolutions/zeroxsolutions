import type { Mock } from 'vitest';
import { CloudflareRealtimeProvider, RealtimeCallFailed } from './sfu.js';

const APP_ID = 'app-123';
/** A fixture, never a credential - no Realtime app answers to it, and nothing here reaches the network. */
const APP_SECRET = 'not-a-real-app-secret';
const SFU = `https://rtc.live.cloudflare.com/v1/apps/${APP_ID}`;

const realFetch = globalThis.fetch;

/** Replace `fetch` with a stub answering `response` as JSON; `afterEach` puts the real one back. */
function stubFetch(response: unknown, ok = true): Mock {
  const fetchMock = vi.fn<typeof fetch>(
    async (): Promise<Response> =>
      new Response(JSON.stringify(response), {
        status: ok ? 200 : 502,
        headers: { 'content-type': 'application/json' },
      }),
  );
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

/** The request the provider sent, narrowed to the fields the cases assert. */
function requestOf(fetchMock: Mock): {
  url: string;
  method: string;
  authorization: string | undefined;
  body: unknown;
} {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  const headers = init.headers as Record<string, string>;
  return {
    url,
    method: init.method as string,
    authorization: headers.Authorization,
    body: init.body ? JSON.parse(init.body as string) : undefined,
  };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.clearAllMocks();
});

describe('CloudflareRealtimeProvider.publishTracks', () => {
  it('posts a local publish to tracks/new with the app secret as a bearer and returns the SFU answer', async () => {
    const fetchMock = stubFetch({
      sessionDescription: { type: 'answer', sdp: 'answer-sdp' },
      tracks: [{ trackName: 'cam' }],
    });
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    const result = await provider.publishTracks({
      sessionId: 'sess-1',
      offerSdp: 'offer-sdp',
      tracks: [{ mid: '0', trackName: 'cam' }],
    });

    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${SFU}/sessions/sess-1/tracks/new`);
    expect(request.method).toBe('POST');
    expect(request.authorization).toBe(`Bearer ${APP_SECRET}`);
    expect(request.body).toEqual({
      sessionDescription: { type: 'offer', sdp: 'offer-sdp' },
      tracks: [{ location: 'local', mid: '0', trackName: 'cam' }],
    });
    expect(result).toEqual({ answerSdp: 'answer-sdp', trackNames: ['cam'] });
  });

  it('raises RealtimeCallFailed when the SFU returns no answer', async () => {
    stubFetch({ tracks: [] });
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    await expect(provider.publishTracks({ sessionId: 'sess-1', offerSdp: 'o', tracks: [] })).rejects.toBeInstanceOf(
      RealtimeCallFailed,
    );
  });
});

describe('CloudflareRealtimeProvider.subscribeTrack', () => {
  it('posts a remote pull to tracks/new and returns the SFU offer plus the renegotiation flag', async () => {
    const fetchMock = stubFetch({
      sessionDescription: { type: 'offer', sdp: 'sfu-offer' },
      requiresImmediateRenegotiation: true,
    });
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    const result = await provider.subscribeTrack({
      sessionId: 'sub-1',
      remoteSessionId: 'owner-1',
      trackName: 'cam',
    });

    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${SFU}/sessions/sub-1/tracks/new`);
    expect(request.method).toBe('POST');
    expect(request.authorization).toBe(`Bearer ${APP_SECRET}`);
    expect(request.body).toEqual({
      tracks: [{ location: 'remote', sessionId: 'owner-1', trackName: 'cam' }],
    });
    expect(result).toEqual({ offerSdp: 'sfu-offer', requiresImmediateRenegotiation: true });
  });
});

describe('CloudflareRealtimeProvider.renegotiate', () => {
  it('puts the client SDP answer to renegotiate with the bearer secret', async () => {
    const fetchMock = stubFetch({});
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    await provider.renegotiate({ sessionId: 'sess-1', answerSdp: 'client-answer' });

    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${SFU}/sessions/sess-1/renegotiate`);
    expect(request.method).toBe('PUT');
    expect(request.authorization).toBe(`Bearer ${APP_SECRET}`);
    expect(request.body).toEqual({
      sessionDescription: { type: 'answer', sdp: 'client-answer' },
    });
  });
});

describe('CloudflareRealtimeProvider.closeTracks', () => {
  it('puts a tracks/close carrying the track names to remove', async () => {
    const fetchMock = stubFetch({ requiresImmediateRenegotiation: false });
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    await provider.closeTracks({ sessionId: 'sess-1', trackNames: ['cam', 'mic'] });

    const request = requestOf(fetchMock);
    expect(request.url).toBe(`${SFU}/sessions/sess-1/tracks/close`);
    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({
      tracks: [{ trackName: 'cam' }, { trackName: 'mic' }],
      force: false,
    });
  });
});

describe('CloudflareRealtimeProvider secret hygiene', () => {
  it('raises RealtimeCallFailed without surfacing the SFU response when the control API fails', async () => {
    stubFetch({ errorDescription: 'bad session' }, false);
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    // The equality is the assertion: the SFU's own wording never reaches a client, only this map's.
    await expect(provider.publishTracks({ sessionId: 's', offerSdp: 'o', tracks: [] })).rejects.toThrow(
      new RealtimeCallFailed('Realtime SFU request failed.'),
    );
  });

  it('never places the app secret in a client-facing return value', async () => {
    const provider = new CloudflareRealtimeProvider(APP_ID, APP_SECRET);

    stubFetch({ sessionId: 'sess-1' });
    const session = await provider.createSession();
    // The whole value is scanned, never one field: a leak a future edit adds arrives under a name nobody listed.
    expect(JSON.stringify(session)).not.toContain(APP_SECRET);

    stubFetch({
      sessionDescription: { type: 'answer', sdp: 'answer-sdp' },
      tracks: [{ trackName: 'cam' }],
    });
    const published = await provider.publishTracks({
      sessionId: 's',
      offerSdp: 'o',
      tracks: [{ mid: '0', trackName: 'cam' }],
    });
    expect(JSON.stringify(published)).not.toContain(APP_SECRET);

    stubFetch({
      sessionDescription: { type: 'offer', sdp: 'sfu-offer' },
      requiresImmediateRenegotiation: true,
    });
    const subscribed = await provider.subscribeTrack({
      sessionId: 's',
      remoteSessionId: 'o',
      trackName: 'cam',
    });
    expect(JSON.stringify(subscribed)).not.toContain(APP_SECRET);
  });
});
