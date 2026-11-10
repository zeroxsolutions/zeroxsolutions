import { toStoredInstant } from './instant.js';

describe('toStoredInstant', () => {
  it('stores an instant as ISO-8601 UTC with milliseconds and Z', () => {
    expect(toStoredInstant(new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 6)))).toBe('2026-01-02T03:04:05.006Z');
  });

  it('keeps the milliseconds when they are zero, so every stored value orders as an instant', () => {
    expect(toStoredInstant(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe('2026-01-02T03:04:05.000Z');
  });
});
