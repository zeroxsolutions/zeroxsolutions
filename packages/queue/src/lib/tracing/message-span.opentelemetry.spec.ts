import { SpanStatusCode } from '@opentelemetry/api';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from '@opentelemetry/sdk-trace';
import { OpenTelemetrySpan } from '@zeroxsolutions/telemetry/opentelemetry';
import { QueueSendFailed, type IQueueSender } from '../sender/port.js';
import { TracedQueueSender } from '../sender/traced-queue-sender.js';
import { recordMessageProcessSpan, type EnterSpan } from './message-span.js';

const exporter = new InMemorySpanExporter();
const tracer = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }).getTracer('queue');
const target = { system: 'cloudflare_queues', queue: 'translation' };

/** Opens a real OpenTelemetry span around `callback` and ends it once the callback's promise settles. */
const enterSpan: EnterSpan = (name, callback) =>
  tracer.startActiveSpan(name, (otel) => {
    const result = callback(new OpenTelemetrySpan(otel));
    if (result instanceof Promise) return result.finally(() => otel.end()) as typeof result;
    otel.end();
    return result;
  });

function onlyExported(): ReadableSpan {
  const [finished, ...rest] = exporter.getFinishedSpans();
  if (!finished || rest.length > 0) throw new Error('expected exactly one exported span');
  return finished;
}

describe('a message span over an OpenTelemetry span', () => {
  beforeEach(() => exporter.reset());

  it('fails a retried message with the numeric Error code the OpenTelemetry API takes', () => {
    enterSpan('process translation', (span) => recordMessageProcessSpan(span, target, 'm1', new RangeError('x')));

    const finished = onlyExported();
    expect(finished.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(finished.attributes).toMatchObject({ 'messaging.message.id': 'm1', 'error.type': 'RangeError' });
  });

  it('opens send <queue> through TracedQueueSender and fails it where the queue refused', async () => {
    const refusing: IQueueSender<{ id: number }> = {
      send: async () => {
        throw new QueueSendFailed();
      },
    };

    await expect(new TracedQueueSender(refusing, target, enterSpan).send({ id: 1 })).rejects.toThrow(QueueSendFailed);

    const finished = onlyExported();
    expect(finished.name).toBe('send translation');
    expect(finished.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(finished.attributes).toMatchObject({ 'messaging.operation.name': 'send', 'error.type': 'QueueSendFailed' });
  });

  it('leaves a sent message unset', async () => {
    const accepting: IQueueSender<{ id: number }> = { send: async () => undefined };

    await new TracedQueueSender(accepting, target, enterSpan).send({ id: 1 });

    expect(onlyExported().status).toEqual({ code: SpanStatusCode.UNSET });
  });
});
