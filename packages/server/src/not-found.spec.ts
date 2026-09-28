import { Hono } from 'hono';
import { jsonApiNotFound } from './not-found.js';

describe('jsonApiNotFound', () => {
  it('answers an unmatched route with a 404 error document', async () => {
    const app = new Hono();
    app.notFound(jsonApiNotFound({ namespace: 'test' }));
    const res = await app.request('/nowhere');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('application/vnd.api+json');
    const doc = (await res.json()) as { errors: { status?: string; code?: string; title?: string }[] };
    expect(doc.errors[0]).toMatchObject({ status: '404', code: 'test.not_found', title: 'Not Found' });
  });
});
