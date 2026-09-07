/**
 * A transport's code-keyed map from the `code` a fronted service rendered to this transport's own answer,
 * generic in the metadata because that half is wire-specific while the keying by code is not.
 */
export type UpstreamErrorMap<TMeta> = ReadonlyMap<string, TMeta>;
