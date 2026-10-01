import { normalise, type SearchCodec, type Values } from './codec.js';

/**
 * `state` with `changes` applied: each change normalised, page 1 where a filter or view value really
 * changed and no page was named, and every other record closed where one opens.
 */
export function applyChanges(codec: SearchCodec, state: Values, changes: Values = {}): Values {
  const next: Values = { ...state };
  let listChanged = false;

  for (const [name, change] of Object.entries(changes)) {
    // `undefined` is an absent change (an optional field left unset); `null` is the way back to default.
    if (change === undefined || !codec.declared.has(name)) continue;
    const key = codec.keyOf(name);
    const value = change === null ? key.defaultValue : normalise(key, change);
    const same = codec.isDefault({ ...key, defaultValue: state[name] }, value);

    if (key.role !== 'record' && key.paging?.part !== 'page' && !same) listChanged = true;
    next[name] = value;
    if (key.role === 'record' && value !== null) {
      for (const other of codec.records) if (other !== name) next[other] = null;
    }
  }

  if (listChanged && codec.pageName !== undefined && changes[codec.pageName] === undefined) next[codec.pageName] = 1;
  return next;
}

/** The href of `state` on `path`, with `changes` applied. */
export function buildSearch(codec: SearchCodec, path: string, state: Values, changes?: Values): string {
  return codec.serialize(path, applyChanges(codec, state, changes));
}
