import type { Read } from './read.js';

/**
 * `options` with the relation at `path` taken out of its read, and with it everything the read named under that
 * relation; `options` unchanged where its read names no such relation. `['review', 'appeals']` takes the appeals out
 * of the review and leaves the review. A finder takes a relation out this way where the rows it may answer are a
 * subset no relation load can scope, and loads that relation through a finder of its own.
 */
export function withoutRelation<O extends { read?: Read }>(
  options: O | undefined,
  path: readonly [string, ...string[]],
): O | undefined {
  if (options?.read === undefined) return options;
  return { ...options, read: readWithout(options.read, path) };
}

function readWithout<R extends Read>(read: R, path: readonly [string, ...string[]]): R {
  const [name, ...below] = path;
  const relation = read.relations?.[name];
  if (relation === undefined) return read;
  const others = Object.fromEntries(Object.entries(read.relations ?? {}).filter(([key]) => key !== name));
  const [next, ...rest] = below;
  return {
    ...read,
    relations: next === undefined ? others : { ...others, [name]: readWithout(relation, [next, ...rest]) },
  };
}
