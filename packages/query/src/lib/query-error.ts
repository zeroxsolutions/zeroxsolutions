/**
 * A query asking for something the permit-list does not name. It carries no status and no wire `code` - the transport
 * that catches it decides both, so either spelling and any error shape a product answers with need no translation shim.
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
