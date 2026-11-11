import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createEnvironment } from './environment.js';

const bindingsSchema = z.object({ CONCERN_DATABASE: z.string().min(1) });
const environment = createEnvironment({ schema: bindingsSchema, category: ['test', 'environment'] });

/** A transport carrying the gate and one route, so what is asserted is whether the route was reached. */
function transport(): Hono {
  const app = new Hono();
  app.use('*', environment());
  app.get('/', (c) => c.text('reached'));
  app.onError(() => new Response('refused', { status: 500 }));
  return app;
}

describe('createEnvironment', () => {
  it('reaches the route when every binding matches the schema', async () => {
    const res = await transport().request('/', {}, { CONCERN_DATABASE: 'postgres://host/db' });

    expect(await res.text()).toBe('reached');
  });

  it('refuses before the route when a binding is missing', async () => {
    const res = await transport().request('/', {}, {});

    // The route's own body would be 'reached': the gate throwing is what leaves this one unrun.
    expect(await res.text()).toBe('refused');
    expect(res.status).toBe(500);
  });

  it('refuses a binding present but of the wrong shape', async () => {
    const res = await transport().request('/', {}, { CONCERN_DATABASE: '' });

    expect(await res.text()).toBe('refused');
  });
});
