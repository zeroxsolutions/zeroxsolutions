/**
 * Compile-time-only nominal brand - `T` at runtime, distinct at the type level.
 *
 * @example
 * ```ts
 * type StudentId = Brand<string, 'StudentId'>;
 * ```
 */
export type Brand<T, B extends string> = T & { readonly __brand: B };
