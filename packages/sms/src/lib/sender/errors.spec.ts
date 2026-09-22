import * as published from '../../index.js';
import type { ISmsSender, SendSmsResult, SmsMessage } from '../../index.js';

/**
 * Every value the root entry publishes, which is every refusal: the three types it exports erase, so
 * nothing else survives to runtime. A class added to `errors.ts` and left out of the root, or added
 * to both and not counted below, is what this reads.
 */
const refusals: [string, new (options?: ErrorOptions) => Error][] = Object.entries(published);

/** A refusal shaped the way a provider throws one: its text naming the number the send was for. */
function providerRefusal(): Error {
  return new Error('invalid destination 84900000000');
}

describe('the published refusals', () => {
  it('publishes eight of them', () => {
    // The count is what makes every case below mean something: with an empty barrel they all pass
    // having examined nothing.
    expect(refusals).toHaveLength(8);
  });

  it.each(refusals)('%s names itself', (name, Refusal) => {
    expect(new Refusal().name).toBe(name);
  });

  it.each(refusals)('%s is an Error', (_name, Refusal) => {
    // A class shaped like `Refusal` without `extends Error` satisfies every other case here; this
    // is what makes a caller's `catch (e) { if (e instanceof Error) ... }` rest on something pinned.
    expect(new Refusal()).toBeInstanceOf(Error);
  });

  it.each(refusals)('%s keeps the provider refusal as its cause', (_name, Refusal) => {
    const cause = providerRefusal();

    expect(new Refusal({ cause })).toMatchObject({ cause });
  });

  it.each(refusals)('%s says the same thing whatever the provider said', (_name, Refusal) => {
    // The message is what a caller logs. A message built from `cause` puts the number in every log
    // line, and the class is the whole diagnostic.
    expect(new Refusal({ cause: providerRefusal() }).message).toBe(new Refusal().message);
  });

  it.each(refusals)('%s carries a message of its own', (_name, Refusal) => {
    expect(new Refusal().message).not.toBe('');
  });
});

/**
 * A value declared to implement `ISmsSender`, not merely typed as it. `implements` makes a breaking
 * edit to `SmsMessage`, `SendSmsResult` or `ISmsSender` a typecheck failure here, which is what turns
 * this package's own gate red instead of a consumer's.
 */
class ConformingSender implements ISmsSender {
  async send(message: SmsMessage): Promise<SendSmsResult> {
    return { messageId: `sent-${message.to}` };
  }
}

describe('the port', () => {
  it('is implementable by a class that returns a SendSmsResult', async () => {
    const result = await new ConformingSender().send({
      from: 'TRIPVN',
      to: '+84900000000',
      text: 'Ma xac thuc cua ban la 123456.',
    });

    expect(result.messageId).toBe('sent-+84900000000');
  });
});
