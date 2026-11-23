import type { ISpan } from '@zeroxsolutions/telemetry';
import { recordMessageProcessSpan, recordMessageSendSpan } from './message-span.js';

/** A span that keeps every attribute and the error type it was failed with. */
class RecordingSpan implements ISpan {
  readonly attributes: Record<string, string | number | boolean> = {};
  name: string | undefined;
  failure: string | undefined;

  rename(name: string): void {
    this.name = name;
  }

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes[key] = value;
  }

  fail(errorType: string): void {
    this.failure = errorType;
  }
}

class TranslationRefused extends Error {
  constructor() {
    super('refused');
    this.name = 'TranslationRefused';
  }
}

const target = { system: 'cloudflare_queues', queue: 'translation' };

describe('recordMessageSendSpan', () => {
  it('sets the send attributes and fails nothing when the send succeeded', () => {
    const span = new RecordingSpan();

    recordMessageSendSpan(span, target);

    expect(span.attributes).toEqual({
      'messaging.system.name': 'cloudflare_queues',
      'messaging.operation.name': 'send',
      'messaging.operation.type': 'send',
      'messaging.destination.name': 'translation',
    });
    expect(span.failure).toBeUndefined();
  });
});

describe('recordMessageProcessSpan', () => {
  it("sets the process attributes with the message's id", () => {
    const span = new RecordingSpan();

    recordMessageProcessSpan(span, target, 'm1');

    expect(span.attributes).toEqual({
      'messaging.system.name': 'cloudflare_queues',
      'messaging.operation.name': 'process',
      'messaging.operation.type': 'process',
      'messaging.destination.name': 'translation',
      'messaging.message.id': 'm1',
    });
    expect(span.failure).toBeUndefined();
  });

  it('fails the span with the name of the error that was thrown', () => {
    const span = new RecordingSpan();

    recordMessageProcessSpan(span, target, 'm1', new TranslationRefused());

    expect(span.failure).toBe('TranslationRefused');
  });

  it('fails the span with the typeof a thrown value that is not an Error', () => {
    const thrownString = new RecordingSpan();
    const thrownBareObject = new RecordingSpan();

    recordMessageProcessSpan(thrownString, target, 'm1', 'boom');
    recordMessageProcessSpan(thrownBareObject, target, 'm2', Object.create(null));

    expect(thrownString.failure).toBe('string');
    expect(thrownBareObject.failure).toBe('object');
  });
});
