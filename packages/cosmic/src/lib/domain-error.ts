/**
 * The base error the domain raises. It carries a registry `code` — the transport (only the gateway's
 * central `onError`) maps that code to the wire error document; the domain never constructs a wire error.
 * Subclass it where a caller branches on a specific failure.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
