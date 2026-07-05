const FIELDS_KEY = /^fields\[(?<type>[^\]]+)\]$/;

/** Parses JSON:API sparse-fieldset params (`fields[students]=displayName,gradeLevel`) into `{ [type]: string[] }`. */
export function parseFields(raw: Record<string, string | undefined>): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    const type = key.match(FIELDS_KEY)?.groups?.['type'];
    if (type && value) {
      fields[type] = value
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    }
  }
  return fields;
}
