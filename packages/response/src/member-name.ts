/** Characters a member name may start or end with: the standard's globally allowed characters. */
const GLOBAL = 'a-zA-Z0-9\\u0080-\\u{10FFFF}';

/** Additionally allowed between the first and last character: hyphen, low line and space. */
const MIDDLE = '\\-_ ';

const MEMBER_NAME = new RegExp(`^[${GLOBAL}](?:[${GLOBAL}${MIDDLE}]*[${GLOBAL}])?$`, 'u');

/**
 * Whether a string is a legal JSON:API member name.
 *
 * Copied rather than imported at `packages/query/src/bracket-params.ts`'s own `isMemberName`: this
 * package may not import `@zeroxsolutions/query` (nor the reverse), so each side of that boundary
 * keeps its own copy of the one rule instead.
 */
export function isMemberName(name: string): boolean {
  return MEMBER_NAME.test(name);
}
