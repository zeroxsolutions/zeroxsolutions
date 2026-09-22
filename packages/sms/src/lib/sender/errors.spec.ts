import * as published from '../../index.js';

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
