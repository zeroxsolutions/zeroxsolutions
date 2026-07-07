import { v7 as uuidv7 } from 'uuid';

/** Port: supplies an entity's app-assigned identifier so an aggregate holds its identity from `create()`. */
export interface IIdGenerator {
  next(): string;
}

/** Default generator: time-ordered uuid v7 (better index locality than v4; matches both `baseTable` defaults). */
export const uuidV7IdGenerator: IIdGenerator = {
  next: () => uuidv7(),
};
