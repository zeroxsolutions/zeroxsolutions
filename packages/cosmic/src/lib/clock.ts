/** Port: the current instant, injectable so time-dependent domain logic stays deterministic under test. */
export interface IClock {
  now(): Date;
}

/** Default clock: the system's current UTC instant. */
export const systemClock: IClock = {
  now: () => new Date(),
};
