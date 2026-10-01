import type { SearchCodec, Values } from './codec.js';

/**
 * The href a GET form names on `path`: only what the form holds, read by the rules a link is read by,
 * on the first page. A browser submitting the form before the page hydrates names the same href.
 */
export function fromForm(codec: SearchCodec, path: string, formData: FormData): string {
  const params = new URLSearchParams();
  for (const [name, value] of formData) if (typeof value === 'string') params.append(name, value);

  const state = codec.stateOf(params);
  if (codec.pageName !== undefined) state[codec.pageName] = 1;
  return codec.serialize(path, state);
}

/**
 * The keys a form carries as hidden inputs: every key off its default, written as the URL writes it,
 * except the page, which a submit resets, every record, which a filter change closes, and `except`.
 */
export function carried(codec: SearchCodec, state: Values, except: readonly string[] = []): Array<[string, string]> {
  return codec.names
    .filter((name) => {
      const key = codec.keyOf(name);
      return (
        key.role !== 'record' &&
        key.paging?.part !== 'page' &&
        !except.includes(name) &&
        !codec.isDefault(key, state[name])
      );
    })
    .map((name): [string, string] => [name, codec.written(codec.keyOf(name), state[name])]);
}
