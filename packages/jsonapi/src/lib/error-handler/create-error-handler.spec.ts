import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { createJsonApiErrorHandler } from './create-error-handler.js';

interface BodyCall {
  data: string;
  status: number;
  headers: Record<string, string>;
}

/** A minimal Hono `Context` double that records the `c.body` call instead of hitting the runtime. */
function fakeContext(headers: Record<string, string> = {}): { c: Context; calls: BodyCall[] } {
  const calls: BodyCall[] = [];
  const c = {
    req: { header: (name: string) => headers[name] },
    body: (data: string, status: number, hdrs: Record<string, string>) => {
      calls.push({ data, status, headers: hdrs });
      return { data, status, hdrs };
    },
  } as unknown as Context;
  return { c, calls };
}

describe('createJsonApiErrorHandler', () => {
  it('renders a JsonApiError verbatim at its status', () => {
    const handler = createJsonApiErrorHandler();
    const { c, calls } = fakeContext();

    void handler(new JsonApiError({ code: 'student_not_found', status: 404, title: 'Not Found', detail: 'no' }), c);

    expect(calls[0].status).toBe(404);
    expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
    const doc = JSON.parse(calls[0].data);
    expect(doc.errors[0]).toMatchObject({
      status: '404',
      code: 'student_not_found',
      title: 'Not Found',
      detail: 'no',
    });
  });

  it('maps a bare HTTPException by status via the base registry', () => {
    const handler = createJsonApiErrorHandler();
    const { c, calls } = fakeContext();

    void handler(new HTTPException(403, { message: 'nope' }), c);

    expect(calls[0].status).toBe(403);
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '403',
      code: 'forbidden',
      title: 'Forbidden',
      detail: 'nope',
    });
  });

  it('maps an unhandled error to a 500 document', () => {
    const handler = createJsonApiErrorHandler();
    const { c, calls } = fakeContext();

    void handler(new Error('boom'), c);

    expect(calls[0].status).toBe(500);
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '500',
      code: 'internal_server_error',
      title: 'Internal Server Error',
    });
  });

  it('lets a transport resolve its own error type before the default dispatch', () => {
    const handler = createJsonApiErrorHandler({
      resolve: (err) =>
        err.message === 'upstream'
          ? { status: 502, errors: [{ status: '502', code: 'bad_gateway', title: 'Bad Gateway' }] }
          : undefined,
    });
    const { c, calls } = fakeContext();

    void handler(new Error('upstream'), c);

    expect(calls[0].status).toBe(502);
    expect(JSON.parse(calls[0].data).errors[0].code).toBe('bad_gateway');
  });

  it('stamps a request id onto errors that carry none', () => {
    const handler = createJsonApiErrorHandler({ requestId: (c) => c.req.header('cf-ray') });
    const { c, calls } = fakeContext({ 'cf-ray': 'ray-123' });

    void handler(new JsonApiError({ code: 'x', status: 400, title: 'Bad Request' }), c);

    expect(JSON.parse(calls[0].data).errors[0].id).toBe('ray-123');
  });
});
