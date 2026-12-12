// Postgres schemas that hold ontology instance data + their own copy of the metadata tables.
// Anything that ends up in a query as a schema name MUST pass isInstanceSchema() first.

/**
 * THE one place that picks which ontology this server exposes. The metadata, object and action routes read and write only this
 * schema: INSTANCE_SCHEMAS, DEFAULT_SCHEMA and the validation below all derive from it, and `?schema=` for any other value is
 * a 400. To switch ontologies, change this value (and add that schema's tables to `Database` in db.ts, whose compile-time guard
 * fails until you do).
 */
export const ACTIVE_ONTOLOGY_SCHEMA = "manufacturing" as const;
// export const ACTIVE_ONTOLOGY_SCHEMA = "insurance" as const;

export const INSTANCE_SCHEMAS = [ACTIVE_ONTOLOGY_SCHEMA] as const;
export type InstanceSchema = (typeof INSTANCE_SCHEMAS)[number];
export const DEFAULT_SCHEMA: InstanceSchema = ACTIVE_ONTOLOGY_SCHEMA;

export function isInstanceSchema(value: unknown): value is InstanceSchema {
  return typeof value === "string" && (INSTANCE_SCHEMAS as readonly string[]).includes(value);
}
