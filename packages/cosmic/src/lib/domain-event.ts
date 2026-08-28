/**
 * A past-tense fact an aggregate raises (`ClassCreated`). `type` is the stable wire discriminator used by
 * the outbox and cross-context queue - class names are minified by the bundler, so anything that leaves the
 * process routes on `type`, never the constructor name.
 *
 * @example
 * ```ts
 * class ClassCreated extends DomainEvent {
 *   readonly type = 'class.created'; // survives minification, the constructor name does not
 *   constructor(readonly classId: string) { super(); }
 * }
 * ```
 */
export abstract class DomainEvent {
  abstract readonly type: string;
}
