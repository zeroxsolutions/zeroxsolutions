import { z } from 'zod';
import { extendZodWithTypeId } from './lib/zod.js';

// Importing this entry IS the installation: the import already carries the module augmentation, so a
// consumer-side call would be one more line that compiles green when forgotten.
extendZodWithTypeId(z);

export * from './lib/zod.js';
