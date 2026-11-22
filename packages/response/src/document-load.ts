/**
 * The pass that fills a document's relationships from the services that hold them, before it is
 * serialized. What a relationship's rows look like once here belongs to `serialize.ts`; what a
 * relationship declares belongs to `relationship.ts`.
 */
import type { RelatedResource, RelationshipDef } from './relationship.js';
import { decodeId, encodeRow } from './row-codec.js';
import { assertRowId, type LoadedRows, type RequestedDocumentShape, type Row } from './serialize.js';

/** One node of the include tree: a resource, and the rows the next segment is read off. */
interface IncludeNode<C> {
  readonly resource: RelatedResource<C>;
  readonly rows: readonly Row[];
}

/** One relationship reached at this depth, and the node its ids or rows come from. */
interface ReachedRelationship<C> {
  readonly parent: IncludeNode<C>;
  readonly def: RelationshipDef<C>;
}

/**
 * The ids one row carries for a loaded relationship. A null or absent key asks for nothing; any other
 * non-string is refused rather than silently dropped, naming the relationship's own related `type`.
 */
function readIds(value: unknown, type: string): string[] {
  const values: unknown[] = Array.isArray(value) ? value : [value];
  const ids: string[] = [];
  for (const one of values) {
    if (one === null || one === undefined) continue;
    assertRowId(type, { id: one });
    ids.push(one as string);
  }
  return ids;
}

/** The rows one row already carries for a relationship that declares no loader. */
function readRows(value: unknown): Row[] {
  const values: unknown[] = Array.isArray(value) ? value : [value];
  return values.filter((one): one is Row => typeof one === 'object' && one !== null);
}

/**
 * What one loaded relationship hands the serializer for a row: the row its loader answered, or the
 * identifier alone where it answered none.
 *
 * The identifier is read off the primary row either way, so including a relationship never changes the
 * linkage a client reads - only what lands under `included`.
 */
export function loadedRelated<C>(
  def: RelationshipDef<C>,
  row: Row,
  loaded: LoadedRows | undefined,
): Row | Row[] | null {
  const type = def.related().type;
  const answered = loaded?.get(type);
  const rows = readIds(def.read(row), type).map((id) => answered?.get(id) ?? { id });
  return def.cardinality === 'many' ? rows : (rows.at(0) ?? null);
}

/**
 * Runs one relationship's loader, and answers the rows the next depth reads its ids off.
 *
 * Where the related resource declares a row codec, its loader speaks domain rows both ways: it is handed the ids
 * decoded through the codec's `id`, and each row it answers is encoded through the codec before anything reads it.
 *
 * @throws RowEncodingError where a loader of a type declaring a row codec answers a row the codec cannot encode
 */
async function loadRelated<C>(
  def: RelationshipDef<C>,
  rows: readonly Row[],
  loaded: Map<string, Map<string, Row>>,
  context: C,
): Promise<readonly Row[]> {
  const { load } = def;
  if (load === undefined) return rows.flatMap((row) => readRows(def.read(row)));

  // The type is registered before the call, so a loader that answers nothing still means "these are all of them".
  const type = def.related().type;
  const answered = loaded.get(type) ?? new Map<string, Row>();
  loaded.set(type, answered);

  const ids = [...new Set(rows.flatMap((row) => readIds(def.read(row), type)))];
  if (ids.length === 0) return [];
  const { row: codec } = def.related();
  const related =
    codec === undefined
      ? await load(ids, context)
      : (
          await load(
            ids.map((id) => decodeId(codec, id)),
            context,
          )
        ).map((domain) =>
          encodeRow(
            codec,
            domain,
            `the "${type}" loader answered a row its row codec cannot encode; a loader of a resource declaring row answers domain rows`,
          ),
        );
  for (const row of related) {
    assertRowId(type, row);
    answered.set(row.id, row);
  }
  return related;
}

/**
 * Runs every loader the request's `include` reaches, one call per relationship, with the whole page's
 * ids.
 *
 * A relationship the request did not include is never loaded, so a document that asks for none makes no
 * call at all and answers `undefined`. Two include paths through one relationship (`place` and
 * `place.region`) still load it once. A loader's failure is not caught here.
 *
 * @param rows - the primary rows of the document, which is the whole page on a collection
 */
export async function loadIncludedRows<C>(
  root: RelatedResource<C>,
  rows: readonly Row[],
  requested: RequestedDocumentShape | undefined,
  context: C,
): Promise<LoadedRows | undefined> {
  const paths = requested?.include?.map((path) => path.split('.')) ?? [];
  if (paths.length === 0) return undefined;

  const loaded = new Map<string, Map<string, Row>>();
  let depth = new Map<string, IncludeNode<C>>([['', { resource: root, rows }]]);

  for (let index = 0; index < Math.max(...paths.map((segments) => segments.length)); index += 1) {
    const reached = new Map<string, ReachedRelationship<C>>();
    for (const segments of paths) {
      const name = segments.at(index);
      const path = segments.slice(0, index + 1).join('.');
      if (name === undefined || reached.has(path)) continue;
      const parent = depth.get(segments.slice(0, index).join('.'));
      const def = parent?.resource.relationships[name];
      // An include path naming no declared relationship is the query guard's refusal, not this pass's.
      if (parent === undefined || def === undefined) continue;
      reached.set(path, { parent, def });
    }
    if (reached.size === 0) break;

    // The relationships reached at one depth are separate services, so their loads run together.
    const entries = [...reached];
    const walked = await Promise.all(
      entries.map(([, { parent, def }]) => loadRelated(def, parent.rows, loaded, context)),
    );
    depth = new Map(entries.map(([path, { def }], at) => [path, { resource: def.related(), rows: walked[at] ?? [] }]));
  }

  return loaded.size === 0 ? undefined : loaded;
}
