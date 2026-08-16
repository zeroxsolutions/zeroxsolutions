/**
 * A query asking for something the permit-list does not name.
 *
 * Plain and typed, like its neighbour {@link MalformedQueryParam}: the transport that catches it
 * decides the status and the wire `code`, so both spellings of the query - and any error shape a
 * product answers with - can use these without a translation shim.
 */
export class QueryNotPermitted extends Error {
  constructor(
    readonly parameter: string,
    message: string,
  ) {
    super(message);
    this.name = 'QueryNotPermitted';
  }
}

/** A query parameter within a known family whose structure cannot be read. */
export class MalformedQueryParam extends Error {
  constructor(
    readonly parameter: string,
    detail: string,
  ) {
    super(`The query parameter "${parameter}" is malformed: ${detail}.`);
    this.name = 'MalformedQueryParam';
  }
}
