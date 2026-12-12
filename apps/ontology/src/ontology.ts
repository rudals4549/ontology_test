import { sql, type Kysely, type Selectable } from "kysely";
import { HTTPException } from "hono/http-exception";
import { db, type Database, type LinkTable, type ObjectTypeTable, type PropertyTable } from "./db.ts";
import { DEFAULT_SCHEMA, isInstanceSchema, type InstanceSchema } from "./schemas.ts";

export type ObjectTypeRow = Selectable<ObjectTypeTable>;
export type PropertyRow = Selectable<PropertyTable>;
export type LinkRow = Selectable<LinkTable>;
export type Instance = Record<string, unknown>;

export interface TypeMeta {
  type: ObjectTypeRow;
  properties: PropertyRow[];
}

// Table/column names come from metadata rows. They are always emitted as quoted identifiers
// (sql.table / sql.ref), and additionally must look like plain snake_case identifiers.
const IDENT = /^[a-z_][a-z0-9_]*$/;

function assertIdent(value: string, what: string): string {
  if (!IDENT.test(value)) {
    throw new HTTPException(500, { message: `Invalid ${what} in metadata` });
  }
  return value;
}

/** Which schema's metadata tables to read. `?schema=` must be an allowed instance schema. */
export function resolveMetaSchema(raw: string | undefined): InstanceSchema {
  const schema = raw ?? DEFAULT_SCHEMA;
  if (!isInstanceSchema(schema)) {
    throw new HTTPException(400, { message: `Unknown schema: ${schema}` });
  }
  return schema;
}

async function loadProperties(ms: InstanceSchema, objectTypeId: string): Promise<PropertyRow[]> {
  return db
    .withSchema(ms)
    .selectFrom("property")
    .selectAll()
    .where("object_type_id", "=", objectTypeId)
    .orderBy("api_name")
    .execute();
}

/** Look up a type by api_name (404 if absent) and load its properties. */
export async function loadType(ms: InstanceSchema, apiName: string): Promise<TypeMeta> {
  const type = await db
    .withSchema(ms)
    .selectFrom("object_type")
    .selectAll()
    .where("api_name", "=", apiName)
    .executeTakeFirst();
  if (!type) throw new HTTPException(404, { message: `Unknown object type: ${apiName}` });
  return { type, properties: await loadProperties(ms, type.id) };
}

export async function loadTypeById(ms: InstanceSchema, id: string): Promise<TypeMeta> {
  const type = await db
    .withSchema(ms)
    .selectFrom("object_type")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return { type, properties: await loadProperties(ms, type.id) };
}

export function primaryKey(meta: TypeMeta): PropertyRow {
  const pk = meta.properties.find((p) => p.is_primary_key);
  if (!pk) {
    throw new HTTPException(500, { message: `Type ${meta.type.api_name} has no primary key property` });
  }
  return pk;
}

/** Validated, quoted "<schema>"."<datasource_table>" reference for a type's instance table. */
function tableRef(type: ObjectTypeRow) {
  if (!isInstanceSchema(type.schema)) {
    throw new HTTPException(500, { message: `Type ${type.api_name} points at a non-instance schema` });
  }
  return sql.table(`${type.schema}.${assertIdent(type.datasource_table, "datasource_table")}`);
}

/** Number of rows in a type's instance table, or null if it cannot be counted. */
export async function countInstances(type: ObjectTypeRow): Promise<number | null> {
  try {
    const result = await sql<{ count: string }>`select count(*) as count from ${tableRef(type)}`.execute(db);
    return Number(result.rows[0]?.count ?? 0);
  } catch (err) {
    console.warn(`Could not count instances of ${type.api_name}:`, err);
    return null;
  }
}

/** SELECT <every property as api_name> FROM <schema>.<datasource_table>. */
/** `executor` lets a caller read inside its own transaction; the default is the shared pool. */
export function instanceQuery(meta: TypeMeta, executor: Kysely<Database> = db) {
  const table = tableRef(meta.type);
  return executor
    .selectFrom(sql`${table}`.as("t"))
    .select(
      meta.properties.map((p) =>
        sql.ref(assertIdent(p.datasource_column, "datasource_column")).as(p.api_name),
      ),
    );
}

/** Escapes LIKE wildcards so user input is matched literally. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * "Any searchable property contains `text`" (case-insensitive). Searchable = every property of
 * the type from the metadata except booleans; each column is compared as text, so numbers,
 * dates, arrays and json are searchable too. The text is a bound parameter.
 */
/** Columns of the type's table that the database fills in when omitted (a default, or an identity column), by column name. */
export async function columnsWithDefault(type: ObjectTypeRow): Promise<Set<string>> {
  const result = await sql<{ column_name: string }>`
    select column_name from information_schema.columns
    where table_schema = ${type.schema} and table_name = ${type.datasource_table}
      and (column_default is not null or is_identity = 'YES')`.execute(db);
  return new Set(result.rows.map((r) => r.column_name));
}

/**
 * Inserts one row and returns it as an instance (property api_names as keys). Columns left out take their DB default, so a
 * primary key with a default (e.g. a sequence) can be omitted. Values are bound parameters; json values are sent as text cast
 * to jsonb, because pg would otherwise turn a JS array into a Postgres array.
 */
export async function insertInstance(meta: TypeMeta, values: { property: PropertyRow; value: unknown }[]): Promise<Instance> {
  const table = tableRef(meta.type);
  const returning = sql.join(
    meta.properties.map((p) => sql`${sql.ref(assertIdent(p.datasource_column, "datasource_column"))} as ${sql.id(p.api_name)}`),
  );
  const insert =
    values.length === 0
      ? sql`insert into ${table} default values`
      : sql`insert into ${table} (${sql.join(
          values.map((v) => sql.ref(assertIdent(v.property.datasource_column, "datasource_column"))),
        )}) values (${sql.join(
          values.map((v) =>
            v.property.data_type === "json" && v.value !== null ? sql`${JSON.stringify(v.value)}::jsonb` : sql`${v.value}`,
          ),
        )})`;
  const result = await sql<Instance>`${insert} returning ${returning}`.execute(db);
  const row = result.rows[0];
  if (!row) throw new HTTPException(500, { message: "Insert returned no row" });
  return row;
}

export function searchCondition(meta: TypeMeta, text: string) {
  const searchable = meta.properties.filter((p) => String(p.data_type) !== "boolean");
  if (searchable.length === 0) return sql<boolean>`false`;
  const pattern = `%${escapeLike(text)}%`;
  return sql<boolean>`(${sql.join(
    searchable.map(
      (p) => sql`${sql.ref(assertIdent(p.datasource_column, "column"))}::text ilike ${pattern} escape '\\'`,
    ),
    sql` or `,
  )})`;
}

/** Number of instances matching a condition built with eq()/inList()/searchCondition(). */
export async function countWhere(type: ObjectTypeRow, condition: ReturnType<typeof sql<boolean>>): Promise<number> {
  const result = await db
    .selectFrom(sql`${tableRef(type)}`.as("t"))
    .select(sql<string>`count(*)`.as("count"))
    .where(condition)
    .executeTakeFirstOrThrow();
  return Number(result.count);
}

/** `"col" = $n` with the value bound as a parameter. */
export function eq(column: string, value: unknown) {
  return sql<boolean>`${sql.ref(assertIdent(column, "column"))} = ${value}`;
}

export function inList(column: string, values: unknown[]) {
  return sql<boolean>`${sql.ref(assertIdent(column, "column"))} in (${sql.join(values)})`;
}

export function orderByColumn(column: string) {
  return sql.ref(assertIdent(column, "column"));
}

/** Target-side multiplicity of an outbound link (source → target). */
export function outboundIsMany(c: LinkRow["cardinality"]): boolean {
  return c === "one_to_many" || c === "many_to_many";
}

/** Source-side multiplicity of an inbound link (target ← source). */
export function inboundIsMany(c: LinkRow["cardinality"]): boolean {
  return c === "many_to_one" || c === "many_to_many";
}
