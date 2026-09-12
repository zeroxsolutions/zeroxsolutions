/// <reference types="@cloudflare/workers-types" />
import type { QueueMessage } from '../consumer/port.js';

/**
 * Compile-time only: `expectTypeOf` asserts nothing at runtime, so a regression here fails the
 * `typecheck` target rather than this suite.
 */
describe('a Cloudflare Queues batch', () => {
  it('hands its messages to QueueConsumer.consume without an adapter', () => {
    expectTypeOf<MessageBatch<unknown>['messages']>().toExtend<readonly QueueMessage[]>();
  });
});
