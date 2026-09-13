import { configureSync, resetSync, type LogRecord } from '@logtape/logtape';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { JsonApiError } from '@zeroxsolutions/response';
import { createErrorHandler } from './error-handler.js';
import { RequestInvalid } from './request-invalid.js';

const CATEGORY = ['<app>', 'http'];

interface BodyCall {
  data: string;
  status: number;
  headers: Record<string, string>;
}

/** A minimal Hono `Context` double that records the `c.body` call instead of hitting the runtime. */
function fakeContext(headers: Record<string, string> = {}): { c: Context; calls: BodyCall[] } {
  const calls: BodyCall[] = [];
  const c = {
    req: { header: (name: string) => headers[name], method: 'GET', path: '/v1/things' },
    get: () => undefined,
    body: (data: string, status: number, hdrs: Record<string, string>) => {
      calls.push({ data, status, headers: hdrs });
      return { data, status, hdrs };
    },
  } as unknown as Context;
  return { c, calls };
}

const captured: LogRecord[] = [];

describe('createErrorHandler', () => {
  beforeEach(() => {
    captured.length = 0;
    configureSync({
      sinks: {
        capture: (record: LogRecord) => {
          captured.push(record);
        },
      },
      loggers: [
        { category: CATEGORY, lowestLevel: 'debug', sinks: ['capture'] },
        // logtape's own meta logger writes an info line on every configure; this spec configures per test.
        { category: ['logtape', 'meta'], lowestLevel: 'warning', sinks: [] },
      ],
    });
  });

  afterEach(() => {
    resetSync();
  });

  it('renders a JsonApiError verbatim at its status', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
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
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c, calls } = fakeContext();

    void handler(new HTTPException(403, { message: 'nope' }), c);

    expect(calls[0].status).toBe(403);
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '403',
      code: 'test.forbidden',
      title: 'Forbidden',
      detail: 'nope',
    });
  });

  it('maps an unhandled error to a 500 document', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c, calls } = fakeContext();

    void handler(new Error('boom'), c);

    expect(calls[0].status).toBe(500);
    expect(JSON.parse(calls[0].data).errors[0]).toMatchObject({
      status: '500',
      code: 'test.internal_server_error',
      title: 'Internal Server Error',
    });
  });

  it('lets a transport resolve its own error type before the default dispatch', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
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

  it('renders a request the validation hook rejected at its status, with every error object it carries', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c, calls } = fakeContext();
    const errors = [
      { status: '422', code: 'test.unprocessable_entity', title: 'Unprocessable Entity', detail: 'Required', source: { pointer: '/name' } },
      { status: '422', code: 'test.unprocessable_entity', title: 'Unprocessable Entity', detail: 'Too big', source: { pointer: '/gradeLevel' } },
    ];

    void handler(new RequestInvalid(422, errors), c);

    expect(calls[0].status).toBe(422);
    expect(calls[0].headers['Content-Type']).toBe('application/vnd.api+json');
    expect(JSON.parse(calls[0].data).errors).toStrictEqual(errors);
    expect(captured).toHaveLength(0);
  });

  it('asks resolve before a rejected request and a JsonApiError', () => {
    const claimed = { status: 502, errors: [{ status: '502', code: 'test.claimed', title: 'Bad Gateway' }] };
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, resolve: () => claimed });
    const { c, calls } = fakeContext();

    void handler(new RequestInvalid(400, [{ status: '400', code: 'test.bad_request', title: 'Bad Request' }]), c);
    void handler(new JsonApiError({ code: 'test.not_found', status: 404, title: 'Not Found' }), c);

    expect(calls.map((call) => call.status)).toStrictEqual([502, 502]);
  });

  it('stamps a request id onto errors that carry none', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY, requestId: (c) => c.req.header('cf-ray') });
    const { c, calls } = fakeContext({ 'cf-ray': 'ray-123' });

    void handler(new JsonApiError({ code: 'x', status: 400, title: 'Bad Request' }), c);

    expect(JSON.parse(calls[0].data).errors[0].id).toBe('ray-123');
  });

  it('logs the failure nothing claimed, because the 500 it renders carries none of it', () => {
    const handler = createErrorHandler({ namespace: 'test', category: CATEGORY });
    const { c } = fakeContext();

    void handler(new Error('boom'), c);

    expect(captured).toHaveLength(1);
    expect(captured[0].properties).toMatchObject({
      method: 'GET',
      path: '/v1/things',
      type: 'Error',
      message: 'boom',
    });
  });

  it('logs nothing for a failure a hook or an error type already answered', () => {
    const handler = createErrorHandler({
      namespace: 'test',
      category: CATEGORY,
      resolve: (err) =>
        err.message === 'upstream'
          ? { status: 502, errors: [{ status: '502', code: 'bad_gateway', title: 'Bad Gateway' }] }
          : undefined,
    });
    const { c } = fakeContext();

    void handler(new Error('upstream'), c);
    void handler(new JsonApiError({ code: 'x', status: 404, title: 'Not Found' }), c);
    void handler(new HTTPException(403, { message: 'nope' }), c);

    expect(captured).toHaveLength(0);
  });
});
