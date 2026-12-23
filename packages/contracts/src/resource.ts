/**
 * Contracts · resource.ts
 * The one-resource-definition contract (§13.2). An entity is declared once —
 * fields, relations, filterable/sortable columns, permissions, visibility — and
 * from it the platform derives the GraphQL type, the REST serializer, the list
 * and search engine, and the admin screens. Declared once, so the surfaces
 * cannot drift.
 * Layer: contracts (pure types, no framework).
 */

export type FieldType =
  | 'id' | 'string' | 'text' | 'richtext' | 'integer' | 'decimal'
  /** Any number somebody may type into a field of their own: 20 digits either side of the point. */
  | 'wide_decimal'
  | 'boolean' | 'date' | 'datetime' | 'money' | 'enum' | 'json'
  | 'reference' | 'file' | 'handle';

/**
 * Public/private/internal visibility (§26.4). A private or internal operation can
 * never leak into the public schema or the generated reference docs — fitness
 * checked, and supported at field level too.
 */
export type Visibility = 'public' | 'private' | 'internal';

export interface FieldDefinition {
  readonly name: string;
  readonly type: FieldType;
  readonly required?: boolean;
  readonly unique?: boolean;
  readonly indexed?: boolean;
  readonly filterable?: boolean;
  /**
   * Whether this field's VALUES should be offered as a chooser (§3.10 / R17).
   *
   * Distinct from `filterable`, and the distinction is the whole of
   * **B28-STD-003**. A product title is legitimately filterable — a merchant
   * can ask for one exact title — but a dropdown of every title in the
   * catalogue is not a filter, it is the catalogue. `filterable` says the field
   * can be narrowed by; this says the platform knows a short list of values
   * worth showing.
   *
   * An `enum` is a facet without saying so: its values are declared, finite and
   * known before any row exists. A `string` has to opt in, because whether it
   * is a classifier ("vendor") or free text ("title") is a fact about the
   * domain that no amount of inspecting the column will settle — a catalogue
   * with six products has six distinct titles and three distinct vendors, and
   * both look like classifiers from there.
   */
  readonly facetable?: boolean;
  readonly sortable?: boolean;
  /**
   * For a sortable field that may be empty: rows without a value come last, in
   * both directions.
   *
   * Declared rather than assumed. Left to the database, MySQL puts an empty
   * value first where Postgres puts it last, and a page boundary among empty
   * rows loses or repeats them. It costs the sort its index, so only a field
   * that is really empty on real rows should say so.
   */
  readonly emptyLast?: boolean;
  readonly searchable?: boolean;
  readonly translatable?: boolean;
  readonly visibility?: Visibility;
  /**
   * Mass-assignment allow-list for HTTP create/patch (§4.10 / §13.2).
   * Only fields marked writable are accepted from a request body; id, timestamps,
   * computed inventory, and internal notes stay out unless explicitly opted in.
   */
  readonly writable?: boolean;
  /** For `enum`. */
  readonly values?: readonly string[];
  /** For `reference` — the target entity name. */
  readonly references?: string;
  readonly description?: string;
}

export interface ScreenColumn {
  readonly field: string;
  readonly label: string;
  /** Shown by default; users may add or remove columns and the set lives in the URL. */
  readonly defaultVisible: boolean;
  readonly position: number;
}

export interface ResourceDefinition {
  readonly name: string;
  readonly entity: string;
  readonly pluralName: string;
  /** URL segment, e.g. "products" → /store/{handle}/products. */
  readonly urlSegment: string;
  readonly fields: readonly FieldDefinition[];
  readonly api: {
    readonly graphql: boolean;
    readonly rest: boolean;
    readonly visibility: Visibility;
  };
  readonly screens: readonly ('list' | 'detail' | 'create' | 'settings')[];
  readonly columns?: readonly ScreenColumn[];
  readonly permissions: {
    readonly read: string;
    readonly write: string;
    readonly delete?: string;
  };
  /** Aggregate root name if this resource is not itself the root (§14.3). */
  readonly aggregateRoot?: string;
}

/** Global id format: gid://{platformSlug}/{Entity}/{id} (§12.1). */
export function buildGlobalId(platformSlug: string, entity: string, id: string): string {
  return `gid://${platformSlug}/${entity}/${id}`;
}

export function parseGlobalId(
  gid: string,
): { platformSlug: string; entity: string; id: string } | null {
  const match = /^gid:\/\/([^/]+)\/([^/]+)\/(.+)$/.exec(gid);
  if (!match) return null;
  const [, platformSlug, entity, id] = match;
  if (!platformSlug || !entity || !id) return null;
  return { platformSlug, entity, id };
}
