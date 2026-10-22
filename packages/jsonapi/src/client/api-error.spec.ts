import { ApiError, apiErrorOf } from './api-error.js';

const document = { errors: [{ status: '403', code: 'forbidden', title: 'Forbidden' }] };

describe('ApiError', () => {
  it('carries the response status and the document it came with', () => {
    const error = new ApiError(403, document);

    expect(error.status).toBe(403);
    expect(error.body).toBe(document);
  });

  it('names the status in the message, which is what an unhandled rejection prints', () => {
    expect(new ApiError(500, null).message).toBe('Request failed with status 500');
  });

  it('survives a throw as itself, so a catch can narrow on it', () => {
    // `extends Error` only narrows under a modern target - down-levelled, the prototype chain is lost.
    try {
      throw new ApiError(404, null);
    } catch (caught) {
      expect(caught).toBeInstanceOf(ApiError);
      expect(caught).toBeInstanceOf(Error);
      expect((caught as ApiError).name).toBe('ApiError');
    }
  });

  it('holds a null body, which is what a failing tier that emitted no document leaves', () => {
    expect(new ApiError(502, null).body).toBeNull();
  });
});

describe('apiErrorOf', () => {
  const refusal = {
    errors: [
      { status: '422', code: 'api.bad_request', source: { pointer: '/data/attributes/name' } },
      { status: '422', code: 'api.bad_request', source: { pointer: '/data/attributes/position/latitude' } },
    ],
  };

  function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/vnd.api+json' } });
  }

  it('keeps every error object of the document, whole and in order', async () => {
    const error = await apiErrorOf(jsonResponse(422, refusal));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.body).toEqual(refusal);
  });

  it('carries the status the response answered', async () => {
    expect((await apiErrorOf(jsonResponse(409, refusal))).status).toBe(409);
  });

  it.each([
    ['an HTML page a proxy answered', new Response('<html><body>502 Bad Gateway</body></html>', { status: 502 })],
    ['an empty body', new Response(null, { status: 503 })],
  ])('holds a null body for %s, which is no JSON at all', async (_, response) => {
    const error = await apiErrorOf(response);

    expect(error.status).toBe(response.status);
    expect(error.body).toBeNull();
  });

  it.each([
    ['a platform error of its own shape', { message: 'Internal Server Error' }],
    ['an errors array with no member', { errors: [] }],
    ['a document carrying data beside its errors', { data: null, errors: refusal.errors }],
  ])('holds a null body for %s, which is JSON but no error document', async (_, body) => {
    expect((await apiErrorOf(jsonResponse(500, body))).body).toBeNull();
  });

  it('reads the body once, so a response whose body a second read cannot reach still yields its document', async () => {
    let reads = 0;
    const response = {
      status: 422,
      json: async (): Promise<unknown> => {
        reads += 1;
        if (reads > 1) throw new TypeError('Body has already been consumed.');
        return refusal;
      },
    };

    const error = await apiErrorOf(response);

    expect(error.body).toEqual(refusal);
    expect(reads).toBe(1);
  });
});
