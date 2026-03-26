export function toSafeEnum<T extends string>(value: string | undefined, allowedArray: readonly T[]): T | undefined {
  return allowedArray.includes(value as T) ? (value as T) : undefined;
}
