/**
 * A transport's map from the `code` a fronted service rendered to this transport's own answer, generic in
 * the metadata because that half is wire-specific while the keying by code is not.
 *
 * A plain object rather than a `Map`: the key is a string the source spells literally, so an object literal
 * already carries the lookup and the literal keys a builder would otherwise have to hand back.
 */
export type UpstreamErrorMap<TMeta> = Readonly<Record<string, TMeta>>;
