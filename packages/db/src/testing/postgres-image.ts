/**
 * The Postgres engine this package's own specs run on, named once for all of them.
 * Deliberately outside `index.ts`, so no consumer can import it: which engine a context runs is that
 * context's own fact, and a constant a consumer could pass would carry this package's answer under
 * that consumer's name, exactly as a default parameter would.
 */
export const POSTGRES_IMAGE = 'postgres:18-alpine';
