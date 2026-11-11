import { recordMessageProcessSpan, recordMessageSendSpan, type MessageSpan } from './message-span.js';

/** A span that keeps every attribute and the last status it was given. */
class RecordingSpan implements MessageSpan {
  readonly attributes: Record<string, string | number | boolean> = {};
  status: { code: 'error' } | undefined;

  setAttribute(key: string, value: string | number | boolean): void {
    this.attributes[key] = value;
  }

  setStatus(status: { code: 'error' }): void {
    this.status = status;
  }
}

const target = { system: 'cloudflare_queues', queue: 'translation' };

describe('recordMessageSendSpan', () => {
  it('sets the send attributes and leaves the status unset when the send succeeded', () => {
    const span = new RecordingSpan();

    recordMessageSendSpan(span, target);

    expect(span.attributes).toEqual({
      'messaging.system.name': 'cloudflare_queues',
      'messaging.operation.name': 'send',
      'messaging.operation.type': 'send',
      'messaging.destination.name': 'translation',
    });
    expect(span.status).toBeUndefined();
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
    expect(span.status).toBeUndefined();
  });

  it('marks a failure as an error typed by the class of what was thrown', () => {
    const span = new RecordingSpan();

    recordMessageProcessSpan(span, target, 'm1', new RangeError('out of range'));

    expect(span.attributes['error.type']).toBe('RangeError');
    expect(span.status).toEqual({ code: 'error' });
  });

  it('types a thrown value that has no class by its typeof', () => {
    const thrownString = new RecordingSpan();
    const thrownBareObject = new RecordingSpan();

    recordMessageProcessSpan(thrownString, target, 'm1', 'boom');
    recordMessageProcessSpan(thrownBareObject, target, 'm2', Object.create(null));

    expect(thrownString.attributes['error.type']).toBe('string');
    expect(thrownBareObject.attributes['error.type']).toBe('object');
  });
});
