import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { jsonApiContentNegotiation } from './content-negotiation.js';
import { JSON_API_MEDIA_TYPE } from './media-type.js';

function appWithNegotiation() {
  const app = new Hono();
  app.use('*', jsonApiContentNegotiation());
  app.get('/', (c) => c.json({ ok: true }));
  app.onError((err, c) => {
    const status = err instanceof JsonApiError ? err.status : 500;
    return c.json({ error: err.message }, status as ContentfulStatusCode);
  });
  return app;
}

describe('jsonApiContentNegotiation', () => {
  it('passes a clean JSON:API request and stamps the response media type', async () => {
    const res = await appWithNegotiation().request('/', { headers: { Accept: JSON_API_MEDIA_TYPE } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain(JSON_API_MEDIA_TYPE);
  });

  it('415 when Content-Type carries a disallowed parameter', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { 'Content-Type': `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(415);
  });

  it('406 when every Accept JSON:API media type carries a disallowed parameter', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; charset=utf-8` },
    });
    expect(res.status).toBe(406);
  });

  it('allows the ext/profile parameters', async () => {
    const res = await appWithNegotiation().request('/', {
      headers: { Accept: `${JSON_API_MEDIA_TYPE}; profile="https://example.com/p"` },
    });
    expect(res.status).toBe(200);
  });
});
