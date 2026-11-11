/// <reference types="@cloudflare/workers-types" />
import type { EnterSpan } from '../tracing/message-span.js';

declare const tracing: Tracing;

/**
 * Compile-time only: the assignment is checked by the `typecheck` target, and the test never calls
 * `enter`, since `tracing` exists only inside the Workers runtime.
 */
describe("the Workers runtime's tracing", () => {
  it('enters a span through EnterSpan when its enterSpan is wrapped, not detached', () => {
    const enter: EnterSpan = (name, callback) => tracing.enterSpan(name, callback);

    expectTypeOf(enter).toEqualTypeOf<EnterSpan>();
  });
});
