/** The span over one unit of work, as every house helper writes it; a runtime supplies the implementation. */

/**
 * One span, named and annotated by the OpenTelemetry semantic conventions. A span whose work succeeded is never
 * failed and keeps the status its runtime gave it.
 */
export interface ISpan {
  /** Names the span; a name is a class of spans, such as a route template, never one instance. */
  rename(name: string): void;
  setAttribute(key: string, value: string | number | boolean): void;
  /**
   * Marks the span Error and sets `error.type`: the exception's type (see `errorType`), or the status code of an
   * answered failure. The exception itself is written as a log record, not on the span.
   */
  fail(errorType: string): void;
}
