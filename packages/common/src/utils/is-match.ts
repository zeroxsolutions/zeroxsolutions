import { match } from 'path-to-regexp';

export const isMatch = (pattern: string, path: string): boolean => {
  return match(pattern, { decode: decodeURIComponent, end: true })(path) !== false;
};
