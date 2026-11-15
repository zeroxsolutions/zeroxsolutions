import { ResponseError, errorOf } from './response-error.js';

const document = { errors: [{ status: '403', code: 'forbidden', title: 'Forbidden' }] };

/** The instant the fixed clock answers. */
const NOW = new Date('2026-10-21T07:28:00Z');

const clock = { now: (): Date => NOW };

describe('ResponseError', () => {
  it('carries the response status, the document it came with and the wait it named', () => {
    const error = new ResponseError(403, document, 30);

    expect(error.status).toBe(403);
    expect(error.body).toBe(document);
    expect(error.retryAfterSeconds).toBe(30);
  });

  it('names the status in the message, which is what an unhandled rejection prints', () => {
    expect(new ResponseError(500, null, null).message).toBe('Request failed with status 500');
  });

  it('survives a throw as itself, so a catch can narrow on it', () => {
    // `extends Error` only narrows under a modern target - down-levelled, the prototype chain is lost.
    const raise = (): never => {
      throw new ResponseError(404, null, null);
    };
    expect(raise).toThrow(ResponseError);
    expect(raise).toThrow(Error);
    expect(raise).toThrow(expect.objectContaining({ name: 'ResponseError' }));
  });

  it('holds a null body, which is what a failing tier that emitted no document leaves', () => {
    expect(new ResponseError(502, null, null).body).toBeNull();
  });
});

describe('errorOf', () => {
  const refusal = {
    errors: [
      { status: '422', code: 'api.bad_request', source: { pointer: '/data/attributes/name' } },
      { status: '422', code: 'api.bad_request', source: { pointer: '/data/attributes/position/latitude' } },
    ],
  };

  function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/vnd.api+json', ...headers },
    });
  }

  it('keeps every error object of the document, whole and in order', async () => {
    const error = await errorOf(jsonResponse(422, refusal), clock);

    expect(error).toBeInstanceOf(ResponseError);
    expect(error.body).toEqual(refusal);
  });

  it('carries the status the response answered', async () => {
    expect((await errorOf(jsonResponse(409, refusal), clock)).status).toBe(409);
  });

  it.each([
    ['an HTML page a proxy answered', new Response('<html><body>502 Bad Gateway</body></html>', { status: 502 })],
    ['an empty body', new Response(null, { status: 503 })],
  ])('holds a null body for %s, which is no JSON at all', async (_, response) => {
    const error = await errorOf(response, clock);

    expect(error.status).toBe(response.status);
    expect(error.body).toBeNull();
  });

  it.each([
    ['a platform error of its own shape', { message: 'Internal Server Error' }],
    ['an errors array with no member', { errors: [] }],
    ['a document carrying data beside its errors', { data: null, errors: refusal.errors }],
  ])('holds a null body for %s, which is JSON but no error document', async (_, body) => {
    expect((await errorOf(jsonResponse(500, body), clock)).body).toBeNull();
  });

  it('reads the body once, so a response whose body a second read cannot reach still yields its document', async () => {
    let reads = 0;
    const response = {
      status: 422,
      headers: new Headers(),
      json: async (): Promise<unknown> => {
        reads += 1;
        if (reads > 1) throw new TypeError('Body has already been consumed.');
        return refusal;
      },
    };

    const error = await errorOf(response, clock);

    expect(error.body).toEqual(refusal);
    expect(reads).toBe(1);
  });

  describe('the wait Retry-After names', () => {
    it('takes delay-seconds as the seconds to wait', async () => {
      const error = await errorOf(jsonResponse(429, refusal, { 'Retry-After': '120' }), clock);

      expect(error.retryAfterSeconds).toBe(120);
    });

    it('takes zero delay-seconds as no wait at all', async () => {
      expect((await errorOf(jsonResponse(503, refusal, { 'Retry-After': '0' }), clock)).retryAfterSeconds).toBe(0);
    });

    it.each([
      ['an IMF-fixdate', 'Wed, 21 Oct 2026 07:30:00 GMT'],
      ['an obsolete RFC 850 date', 'Wednesday, 21-Oct-26 07:30:00 GMT'],
      ['an obsolete asctime date', 'Wed Oct 21 07:30:00 2026'],
    ])('takes %s as the seconds from now until it', async (_, retryAfter) => {
      const error = await errorOf(jsonResponse(503, refusal, { 'Retry-After': retryAfter }), clock);

      expect(error.retryAfterSeconds).toBe(120);
    });

    it('takes a single-digit asctime day, which the format pads with a space', async () => {
      const error = await errorOf(jsonResponse(503, refusal, { 'Retry-After': 'Thu Nov  5 07:28:00 2026' }), clock);

      expect(error.retryAfterSeconds).toBe(15 * 24 * 60 * 60);
    });

    it('rounds a date part of a second away up, so a caller that waits it never asks before the date', async () => {
      const error = await errorOf(jsonResponse(503, refusal, { 'Retry-After': 'Wed, 21 Oct 2026 07:30:00 GMT' }), {
        now: () => new Date('2026-10-21T07:28:00.250Z'),
      });

      expect(error.retryAfterSeconds).toBe(120);
    });

    it('takes a date already past as no wait at all', async () => {
      const error = await errorOf(
        jsonResponse(503, refusal, { 'Retry-After': 'Wed, 21 Oct 2026 07:00:00 GMT' }),
        clock,
      );

      expect(error.retryAfterSeconds).toBe(0);
    });

    it('takes delay-seconds as sent when called without a clock', async () => {
      const error = await errorOf(jsonResponse(429, refusal, { 'Retry-After': '120' }));

      expect(error.retryAfterSeconds).toBe(120);
    });

    it('counts an HTTP-date from the real time when called without a clock', async () => {
      const anHourAhead = new Date(Date.now() + 60 * 60 * 1000).toUTCString();

      const error = await errorOf(jsonResponse(503, refusal, { 'Retry-After': anHourAhead }));

      expect(error.retryAfterSeconds).toBeGreaterThanOrEqual(3599);
      expect(error.retryAfterSeconds).toBeLessThanOrEqual(3600);
    });

    it('reads the header whatever the status, since a redirect may name one too', async () => {
      const error = await errorOf(jsonResponse(301, refusal, { 'Retry-After': '5' }), clock);

      expect(error.retryAfterSeconds).toBe(5);
    });

    it('holds null where the response names no Retry-After', async () => {
      expect((await errorOf(jsonResponse(429, refusal), clock)).retryAfterSeconds).toBeNull();
    });

    it.each([
      ['negative seconds', '-1'],
      ['fractional seconds', '1.5'],
      ['seconds with a unit', '10s'],
      ['a word', 'soon'],
      ['an ISO 8601 instant', '2026-10-21T07:30:00Z'],
      ['an IMF-fixdate outside GMT', 'Wed, 21 Oct 2026 07:30:00 UTC'],
      ['an IMF-fixdate with no such day', 'Sat, 31 Feb 2026 07:30:00 GMT'],
      ['an IMF-fixdate with no such hour', 'Wed, 21 Oct 2026 24:30:00 GMT'],
    ])('holds null where Retry-After is %s, which is neither form', async (_, retryAfter) => {
      const error = await errorOf(jsonResponse(429, refusal, { 'Retry-After': retryAfter }), clock);

      expect(error.retryAfterSeconds).toBeNull();
    });
  });
});
