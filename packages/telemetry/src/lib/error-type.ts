/**
 * The type a failure is grouped by, written as a span's `error.type` and a log record's `exception.type`: an
 * `Error`'s `name`, or the `typeof` of anything else thrown. Every house error class sets `this.name`, so the type
 * is the class's own name however the bundle renames the class; a class that sets none reads as `'Error'`.
 */
export function errorType(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
