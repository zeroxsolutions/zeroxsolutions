import { SpanStatusCode, type Span } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';
import { untracedSpan } from '../span/untraced-span.js';
import { OpenTelemetrySpan } from './open-telemetry-span.js';

const exporter = new InMemorySpanExporter();
const tracer = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }).getTracer('telemetry');

/** Opens a real OpenTelemetry span, hands it to `write`, ends it and returns what the SDK exported. */
function exported(write: (span: Span) => void): ReadableSpan {
  exporter.reset();
  const span = tracer.startSpan('work');
  write(span);
  span.end();
  const [finished] = exporter.getFinishedSpans();
  if (!finished) throw new Error('the span was not exported');
  return finished;
}

describe('OpenTelemetrySpan', () => {
  it('fails the span with the numeric Error code the OpenTelemetry API takes, and error.type', () => {
    const finished = exported((span) => new OpenTelemetrySpan(span).fail('QuotaExceeded'));

    expect(finished.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(finished.attributes).toEqual({ 'error.type': 'QuotaExceeded' });
  });

  it('leaves the status unset where nothing failed', () => {
    const finished = exported((span) => new OpenTelemetrySpan(span).setAttribute('http.route', '/v1/cards/:cardId'));

    expect(finished.status).toEqual({ code: SpanStatusCode.UNSET });
  });

  it('renames the span and writes attributes of every primitive type', () => {
    const finished = exported((span) => {
      const wrapped = new OpenTelemetrySpan(span);
      wrapped.rename('GET /v1/cards/:cardId');
      wrapped.setAttribute('http.route', '/v1/cards/:cardId');
      wrapped.setAttribute('messaging.batch.message_count', 3);
      wrapped.setAttribute('faas.coldstart', false);
    });

    expect(finished.name).toBe('GET /v1/cards/:cardId');
    expect(finished.attributes).toEqual({
      'http.route': '/v1/cards/:cardId',
      'messaging.batch.message_count': 3,
      'faas.coldstart': false,
    });
  });

  it('answers the untraced span where there is no active span', () => {
    expect(OpenTelemetrySpan.from(undefined)).toBe(untracedSpan);
  });

  it('wraps an active span', () => {
    const finished = exported((span) => OpenTelemetrySpan.from(span).fail('Error'));

    expect(finished.status.code).toBe(SpanStatusCode.ERROR);
  });
});
