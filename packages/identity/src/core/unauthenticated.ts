/**
 * Defined verification-failure outcome, raised by `authenticate` on a missing,
 * malformed, or expired token. Framework bindings catch it by type and translate
 * to a 401, so verification failure is observable and testable rather than an
 * unhandled exception.
 *
 * A plain `Error` subclass - carries no wire shape, no HTTP status; the binding
 * owns the wire translation.
 */
export class Unauthenticated extends Error {
  constructor(reason?: string) {
    super(reason ? `Unauthenticated: ${reason}` : 'Unauthenticated');
    this.name = 'Unauthenticated';
  }
}
