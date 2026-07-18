/**
 * The string is not a well-formed TypeID (bad separator, suffix alphabet, or length).
 * A plain Error subclass carrying only the offending value - it knows no wire format,
 * so a transport maps it to a status by type (a 400 at the edge), not the reverse.
 */
export class TypeIdMalformed extends Error {
  constructor(
    readonly value: string,
    options?: ErrorOptions,
  ) {
    super(`Malformed TypeID: ${JSON.stringify(value)}`, options);
    this.name = 'TypeIdMalformed';
  }
}

/**
 * A well-formed TypeID whose prefix is not the expected one (a workspace id sent where a
 * user id was wanted). Plain and wire-format-free, like {@link TypeIdMalformed}.
 */
export class TypeIdPrefixMismatch extends Error {
  constructor(
    readonly expected: string,
    readonly actual: string,
    readonly value: string,
  ) {
    super(
      `TypeID prefix mismatch: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
    this.name = 'TypeIdPrefixMismatch';
  }
}
