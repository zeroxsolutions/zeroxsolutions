import { SpanStatusCode } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';
import { OpenTelemetrySpan } from '@zeroxsolutions/telemetry/opentelemetry';
import { Hono } from 'hono';
import { traceRequest } from './hono/trace-request.js';

const exporter = new InMemorySpanExporter();
const tracer = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }).getTracer('server');

/** Serves `path` from an app traced over a real OpenTelemetry span, and returns what the SDK exported. */
async function exportedFor(path: string): Promise<ReadableSpan> {
  exporter.reset();
  const otel = tracer.startSpan('GET');
  const app = new Hono();
  app.use('*', traceRequest({ activeSpan: () => new OpenTelemetrySpan(otel) }));
  app.get('/v1/cards/:cardId', (c) => c.text('card'));
  app.get('/v1/boom', () => {
    throw new Error('boom');
  });
  app.onError((_error, c) => c.text('failed', 503));
  await app.request(path);
  otel.end();
  const [finished] = exporter.getFinishedSpans();
  if (!finished) throw new Error('the span was not exported');
  return finished;
}

describe('an HTTP server span over an OpenTelemetry span', () => {
  it('names the span by its route and fails a 5xx with the numeric Error code the OpenTelemetry API takes', async () => {
    const finished = await exportedFor('/v1/boom');

    expect(finished.name).toBe('GET /v1/boom');
    expect(finished.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(finished.attributes).toEqual({ 'http.route': '/v1/boom', 'error.type': '503' });
  });

  it('leaves an answered request unset', async () => {
    const finished = await exportedFor('/v1/cards/c_1');

    expect(finished.name).toBe('GET /v1/cards/:cardId');
    expect(finished.status).toEqual({ code: SpanStatusCode.UNSET });
  });
});
