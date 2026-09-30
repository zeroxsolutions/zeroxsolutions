/**
 * A request document naming another resource than its endpoint: a `type` outside the collection, or an `id` other
 * than the one its URL names. It carries no status and no wire `code`, as `QueryNotPermitted` carries none: the
 * transport that catches it answers 409, which JSON:API 1.1 requires of both.
 */
export class RequestConflict extends Error {
  constructor(
    /** The JSON Pointer (RFC 6901) to the member that conflicts. */
    readonly pointer: string,
    message: string,
  ) {
    super(message);
    this.name = 'RequestConflict';
  }
}

/**
 * A request document asking for a write its endpoint does not support: a client-generated id on a create, or an
 * attribute or relationship the route does not write. The transport answers 403, which JSON:API 1.1 requires of both.
 */
export class RequestForbidden extends Error {
  constructor(
    /** The JSON Pointer (RFC 6901) to the member refused. */
    readonly pointer: string,
    message: string,
  ) {
    super(message);
    this.name = 'RequestForbidden';
  }
}
