import { z } from 'zod';
import { permitsFor } from './permits-for.js';
import { collectionQuerySchema } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

/**
 * A guarded collection query renders under the permit list it was guarded under, whatever families that list declares.
 * A regression turns a call below into a compile error, so this file only counts where `typecheck` covers spec files.
 */

const p = permitsFor(z.object({ kind: z.enum(['post', 'comment']) }));

// No `fields`, `computed` or `include`: a collection read whose document shape is not the client's to choose.
const windowOnly = { filterable: { ...p.filter('kind', ['equals']) }, maxLimit: 50 } as const;
const windowOnlySchema = collectionQuerySchema(windowOnly);
declare const guarded: z.output<typeof windowOnlySchema>;

const forwarded = (): Record<string, string> => renderCollectionQuery<typeof windowOnly>(guarded);
const inferred = (): Record<string, string> => renderCollectionQuery(guarded);

describe('renderCollectionQuery over a forwarded query', () => {
  it('renders under a permit list that declares no read-one family', () => {
    void [forwarded, inferred];
    expect(renderCollectionQuery<typeof windowOnly>(windowOnlySchema.parse({ 'filter[kind]': 'post' }))).toEqual({
      'page[offset]': '0',
      'page[limit]': '20',
      'filter[kind]': 'post',
    });
  });
});
