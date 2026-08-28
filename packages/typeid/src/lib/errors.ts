/** The string is not a well-formed TypeID - bad separator, suffix alphabet, or length. */
export class TypeIdMalformed extends Error {
  constructor(
    readonly value: string,
    options?: ErrorOptions,
  ) {
    super(`Malformed TypeID: ${JSON.stringify(value)}`, options);
    this.name = 'TypeIdMalformed';
  }
}

/** A well-formed TypeID carrying the wrong prefix - a workspace id where a user id was wanted. */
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
