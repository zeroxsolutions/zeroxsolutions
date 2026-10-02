import type { SearchCodec, Values } from './codec.js';

/** The href of `state` with every filter cleared, every record closed and the first page. */
export function resetSearch(codec: SearchCodec, path: string, state: Values): string {
  const cleared: Values = { ...state };
  for (const name of codec.names) {
    const key = codec.keyOf(name);
    if (key.role !== 'view' || key.paging?.part === 'page') cleared[name] = key.defaultValue;
  }
  return codec.serialize(path, cleared);
}

/** Whether any filter of `state` differs from its default, which is when a screen offers Reset. */
export function isFiltered(codec: SearchCodec, state: Values): boolean {
  return codec.names.some((name) => {
    const key = codec.keyOf(name);
    return key.role === 'filter' && !codec.isDefault(key, state[name]);
  });
}
