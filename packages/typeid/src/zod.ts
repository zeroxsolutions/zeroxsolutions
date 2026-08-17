import { z } from 'zod';
import { extendZodWithTypeId } from './lib/zod.js';

// The import is required anyway - it is what carries the `zod` module augmentation into the program -
// so leaving the call to the consumer would only add a line that compiles green when forgotten and
// throws on the first `.typeid()`.
extendZodWithTypeId(z);

export * from './lib/zod.js';
