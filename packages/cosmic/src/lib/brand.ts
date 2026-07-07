/** Compile-time-only nominal brand — `T` at runtime, distinct at the type level (zero runtime cost). */
export type Brand<T, B extends string> = T & { readonly __brand: B };
