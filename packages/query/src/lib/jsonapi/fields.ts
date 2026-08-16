const FIELDS_KEY = /^fields\[(?<type>[^\]]+)\]$/;

/**
 * Parses JSON:API sparse-fieldset params (`fields[students]=displayName,gradeLevel`) into
 * `{ [type]: string[] }`.
 *
 * An EMPTY value means no fields of that type - which the standard states and which is not the same
 * as the type going unmentioned. Dropping it returned every field to a client that asked for none.
 */
export function parseFields(raw: Record<string, string | undefined>): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    const type = key.match(FIELDS_KEY)?.groups?.['type'];
    if (type === undefined || value === undefined) continue;
    fields[type] = value
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
  }
  return fields;
}
