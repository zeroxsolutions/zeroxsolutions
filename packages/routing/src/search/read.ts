import { toParams, type SearchCodec, type SearchInput, type Values } from './codec.js';

export interface ReadValues {
  readonly state: Values;
  readonly canonicalHref: string;
  readonly repeated: boolean;
}

/** The state `input` names on `path`, the href to redirect to, and whether a declared key repeated. */
export function readSearch(codec: SearchCodec, path: string, input: SearchInput): ReadValues {
  const params = toParams(input);
  const repeated = codec.names.some((name) => params.getAll(name).length > 1);
  const undeclared = new URLSearchParams([...params].filter(([name]) => !codec.declared.has(name)));
  const state = codec.stateOf(params);
  const base = undeclared.size === 0 ? path : `${path}?${undeclared.toString()}`;

  return { state, canonicalHref: codec.serialize(base, state), repeated };
}
