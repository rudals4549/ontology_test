// Postgres schemas that hold ontology instance data + their own copy of the metadata tables.
// Anything that ends up in a query as a schema name MUST pass isInstanceSchema() first.
export const INSTANCE_SCHEMAS = ["manufacturing"] as const;
export type InstanceSchema = (typeof INSTANCE_SCHEMAS)[number];
export const DEFAULT_SCHEMA: InstanceSchema = "manufacturing";

export function isInstanceSchema(value: unknown): value is InstanceSchema {
  return typeof value === "string" && (INSTANCE_SCHEMAS as readonly string[]).includes(value);
}
