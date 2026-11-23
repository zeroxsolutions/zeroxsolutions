import type { ISpan } from './port.js';

/** The span of work no trace records, for where the runtime has no span open; every call is accepted and dropped. */
export const untracedSpan: ISpan = {
  rename: () => undefined,
  setAttribute: () => undefined,
  fail: () => undefined,
};
