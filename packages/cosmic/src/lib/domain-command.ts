/**
 * Marker base for a write intent. A command is imperative (`CreateClass`), carries the request data plus the
 * resolved `actorId`, and is routed by the {@link MessageBus} to its single handler. Prefixed `Domain` to stay
 * symmetric with {@link DomainEvent} and {@link DomainError}.
 */
export abstract class DomainCommand {}
