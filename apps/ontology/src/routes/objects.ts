import { Validator } from "@cfworker/json-schema";
import { sql } from "kysely";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { InstanceSchema } from "../schemas.ts";
import {
  eq,
  escapeLike,
  inboundIsMany,
  inList,
  instanceQuery,
  loadType,
  columnsWithDefault,
  insertInstance,
  loadTypeById,
  orderByColumn,
  outboundIsMany,
  primaryKey,
  countWhere,
  resolveMetaSchema,
  searchCondition,
  type Instance,
  type PropertyRow,
  type TypeMeta,
} from "../ontology.ts";
import { db } from "../db.ts";

export const objects = new Hono();

const RESERVED_PARAMS = new Set(["schema", "limit", "offset", "q"]);
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const MAX_QUERY_LENGTH = 200;

function searchText(raw: string | undefined): string | undefined {
  const text = raw?.trim();
  if (!text) return undefined;
  if (text.length > MAX_QUERY_LENGTH) {
    throw new HTTPException(400, { message: `q must be at most ${MAX_QUERY_LENGTH} characters` });
  }
  return text;
}

function intParam(raw: string | undefined, name: string, def: number, min: number, max: number): number {
  if (raw === undefined) return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HTTPException(400, { message: `${name} must be an integer between ${min} and ${max}` });
  }
  return n;
}

function coerce(prop: PropertyRow, raw: string): unknown {
  switch (prop.data_type) {
    case "string":
    case "enum":
      return raw;
    case "number": {
      const n = Number(raw);
      if (raw.trim() === "" || !Number.isFinite(n)) {
        throw new HTTPException(400, { message: `Invalid number for ${prop.api_name}` });
      }
      return n;
    }
    case "datetime":
      if (Number.isNaN(Date.parse(raw))) {
        throw new HTTPException(400, { message: `Invalid timestamp for ${prop.api_name}` });
      }
      return raw;
    default:
      throw new HTTPException(400, { message: `Cannot filter on ${prop.data_type} property ${prop.api_name}` });
  }
}

// GET /api/objects/search?q=<text>[&limit=<per type>] — search every object type, grouped by type.
// Registered before "/:type" so that "search" is not read as a type name.
objects.get("/search", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const text = searchText(c.req.query("q"));
  if (!text) throw new HTTPException(400, { message: "q is required" });
  const limit = intParam(c.req.query("limit"), "limit", 10, 1, 50);

  const types = await db.withSchema(ms).selectFrom("object_type").select("api_name").orderBy("name").execute();
  const groups = await Promise.all(
    types.map(async ({ api_name }) => {
      const meta = await loadType(ms, api_name);
      const condition = searchCondition(meta, text);
      const [total, data] = await Promise.all([
        countWhere(meta.type, condition),
        fetchMatches(meta, condition, limit),
      ]);
      return { objectType: meta.type.api_name, objectTypeName: meta.type.name, total, data };
    }),
  );
  return c.json({ query: text, results: groups.filter((g) => g.total > 0) });
});

async function fetchMatches(meta: TypeMeta, condition: ReturnType<typeof searchCondition>, limit: number) {
  return (await instanceQuery(meta)
    .where(condition)
    .orderBy(orderByColumn(primaryKey(meta).datasource_column))
    .limit(limit)
    .execute()) as Instance[];
}

// GET /api/objects/:type?<propertyApiName>=<value>&q=<text>&limit=&offset=
objects.get("/:type", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  const pk = primaryKey(meta);

  let query = instanceQuery(meta);
  for (const [key, values] of Object.entries(c.req.queries())) {
    if (RESERVED_PARAMS.has(key)) continue;
    const prop = meta.properties.find((p) => p.api_name === key);
    if (!prop) throw new HTTPException(400, { message: `Unknown property filter: ${key}` });
    const coerced = (values ?? []).map((v) => coerce(prop, v));
    const column = prop.datasource_column;
    query = query.where(coerced.length === 1 ? eq(column, coerced[0]) : inList(column, coerced));
  }

  const text = searchText(c.req.query("q"));
  if (text) query = query.where(searchCondition(meta, text));

  const limit = intParam(c.req.query("limit"), "limit", DEFAULT_LIMIT, 1, MAX_LIMIT);
  const offset = intParam(c.req.query("offset"), "offset", 0, 0, Number.MAX_SAFE_INTEGER);
  let rows: Instance[];
  try {
    rows = (await query
      .orderBy(orderByColumn(pk.datasource_column))
      .limit(limit)
      .offset(offset)
      .execute()) as Instance[];
  } catch (err) {
    // SQLSTATE class 22 = data exception (e.g. 5.5 for an integer column, out-of-range value).
    // The metadata's single "number" type can't tell integer columns apart, so Postgres decides.
    if (typeof err === "object" && err !== null && "code" in err && String(err.code).startsWith("22")) {
      throw new HTTPException(400, { message: "A filter value is not valid for its property" });
    }
    throw err;
  }

  return c.json({ objectType: meta.type.api_name, limit, offset, count: rows.length, data: rows });
});

interface ResolvedLink {
  name: string;
  targetType: string;
  cardinality: string;
  data: Instance | Instance[] | null;
}

async function outboundLinks(ms: InstanceSchema, meta: TypeMeta, row: Instance) {
  const links = await db
    .withSchema(ms)
    .selectFrom("link")
    .selectAll()
    .where("source_type_id", "=", meta.type.id)
    .orderBy("api_name")
    .execute();

  const entries = await Promise.all(
    links.map(async (link): Promise<[string, ResolvedLink]> => {
      const via = meta.properties.find((p) => p.id === link.via_property_id);
      const target = await loadTypeById(ms, link.target_type_id);
      const many = outboundIsMany(link.cardinality);
      const fk = via ? row[via.api_name] : null;

      let found: Instance[] = [];
      if (fk !== null && fk !== undefined) {
        found = (await instanceQuery(target)
          .where(eq(primaryKey(target).datasource_column, fk))
          .execute()) as Instance[];
      }
      const data = many ? found : (found[0] ?? null);
      return [link.api_name, { name: link.name, targetType: target.type.api_name, cardinality: link.cardinality, data }];
    }),
  );
  return Object.fromEntries(entries);
}

async function inboundLinks(ms: InstanceSchema, meta: TypeMeta, row: Instance) {
  const links = await db
    .withSchema(ms)
    .selectFrom("link")
    .selectAll()
    .where("target_type_id", "=", meta.type.id)
    .orderBy("inverse_api_name")
    .execute();
  const myId = row[primaryKey(meta).api_name];

  const entries = await Promise.all(
    links.map(async (link): Promise<[string, ResolvedLink]> => {
      const source = await loadTypeById(ms, link.source_type_id);
      const via = source.properties.find((p) => p.id === link.via_property_id);
      if (!via) throw new HTTPException(500, { message: `Link ${link.api_name} has no via property` });

      const found = (await instanceQuery(source)
        .where(eq(via.datasource_column, myId))
        .orderBy(orderByColumn(primaryKey(source).datasource_column))
        .execute()) as Instance[];
      const data = inboundIsMany(link.cardinality) ? found : (found[0] ?? null);
      return [
        link.inverse_api_name,
        { name: link.inverse_name, targetType: source.type.api_name, cardinality: link.cardinality, data },
      ];
    }),
  );
  return Object.fromEntries(entries);
}

// GET /api/objects/:type/:id/audit[?limit=] — audit_log entries for one object, newest first.
// Matches on the snapshot columns (target_type_api_name + target_id), so entries stay reachable
// even if the object or its action definition has since been removed.
objects.get("/:type/:id/audit", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  const id = c.req.param("id");
  const limit = intParam(c.req.query("limit"), "limit", 100, 1, 500);

  const rows = await db
    .withSchema(ms)
    .selectFrom("audit_log")
    .leftJoin("action_type", "action_type.id", "audit_log.action_type_id")
    .select([
      "audit_log.id",
      "audit_log.action_api_name",
      "action_type.name as action_name",
      "audit_log.actor",
      "audit_log.params",
      "audit_log.result",
      "audit_log.created_at",
    ])
    .where("audit_log.target_type_api_name", "=", meta.type.api_name)
    .where("audit_log.target_id", "=", id)
    .orderBy("audit_log.created_at", "desc")
    .orderBy("audit_log.id")
    .limit(limit)
    .execute();

  return c.json({
    objectType: meta.type.api_name,
    id,
    data: rows.map((r) => ({
      id: r.id,
      action: r.action_api_name, // snapshot taken when the action ran
      actionName: r.action_name, // current display name; null if the action type was deleted
      actor: r.actor,
      params: r.params,
      result: r.result,
      createdAt: r.created_at,
    })),
  });
});

// GET /api/objects/:type/:id — instance + one hop of links in both directions
objects.get("/:type/:id", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  const id = c.req.param("id");

  const row = (await instanceQuery(meta)
    .where(eq(primaryKey(meta).datasource_column, id))
    .executeTakeFirst()) as Instance | undefined;
  if (!row) throw new HTTPException(404, { message: `${meta.type.api_name} ${id} not found` });

  const [outbound, inbound] = await Promise.all([outboundLinks(ms, meta, row), inboundLinks(ms, meta, row)]);
  return c.json({ objectType: meta.type.api_name, properties: row, links: { outbound, inbound } });
});

// ---- POST /api/objects/:type/query ----------------------------------------------------------

const FILTER_OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "in", "contains", "isNull", "isNotNull"] as const;
type FilterOp = (typeof FILTER_OPS)[number];
const MAX_FILTERS = 20;
const MAX_IN_VALUES = 100;

const queryBodyValidator = new Validator(
  {
    type: "object",
    properties: {
      filters: {
        type: "array",
        maxItems: MAX_FILTERS,
        items: {
          type: "object",
          properties: {
            property: { type: "string", minLength: 1 },
            op: { enum: [...FILTER_OPS] },
            value: {},
          },
          required: ["property", "op"],
          additionalProperties: false,
        },
      },
      limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT },
      offset: { type: "integer", minimum: 0 },
    },
    additionalProperties: false,
  },
  "2020-12",
);

const COMPARISON_SQL = { gt: ">", gte: ">=", lt: "<", lte: "<=" } as const;

/**
 * One `{property, op, value}` filter as a SQL condition. The column comes from metadata (validated and
 * quoted by the helpers in ontology.ts); every value is a bound parameter and is coerced by the
 * property's data type, exactly like the GET list route.
 */
function filterCondition(meta: TypeMeta, f: { property: string; op: FilterOp; value?: unknown }) {
  const prop = meta.properties.find((p) => p.api_name === f.property);
  if (!prop) throw new HTTPException(400, { message: `Unknown property filter: ${f.property}` });
  const column = sql.ref(prop.datasource_column);
  const hasValue = f.value !== undefined && f.value !== null;

  if (f.op === "isNull" || f.op === "isNotNull") {
    if (hasValue) throw new HTTPException(400, { message: `${f.op} takes no value (property ${f.property})` });
    return f.op === "isNull" ? sql<boolean>`${column} is null` : sql<boolean>`${column} is not null`;
  }
  if (!hasValue) throw new HTTPException(400, { message: `${f.op} needs a value (property ${f.property})` });

  // Scalars are coerced from their string form so that "5", 5 and "2026-04-30" follow the same rules as ?prop=value.
  const scalar = (v: unknown) => {
    if (typeof v !== "string" && typeof v !== "number") {
      throw new HTTPException(400, { message: `Value for ${f.property} must be a string or number` });
    }
    return coerce(prop, String(v));
  };

  switch (f.op) {
    case "eq":
      return eq(prop.datasource_column, scalar(f.value));
    case "neq":
      // "is distinct from" so that rows where the property is NULL count as "not equal".
      return sql<boolean>`${column} is distinct from ${scalar(f.value)}`;
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (prop.data_type !== "number" && prop.data_type !== "datetime") {
        throw new HTTPException(400, { message: `${f.op} works on number and datetime properties, not ${prop.data_type} (${f.property})` });
      }
      return sql<boolean>`${column} ${sql.raw(COMPARISON_SQL[f.op])} ${scalar(f.value)}`;
    }
    case "in": {
      if (!Array.isArray(f.value) || f.value.length === 0 || f.value.length > MAX_IN_VALUES) {
        throw new HTTPException(400, { message: `in needs an array of 1-${MAX_IN_VALUES} values (property ${f.property})` });
      }
      return inList(prop.datasource_column, f.value.map(scalar));
    }
    case "contains": {
      if (typeof f.value !== "string") throw new HTTPException(400, { message: `contains needs a string value (property ${f.property})` });
      if (prop.data_type === "string[]") {
        // Array property: true when one element equals the value.
        return sql<boolean>`${f.value} = any(${column})`;
      }
      if (prop.data_type !== "string" && prop.data_type !== "enum") {
        throw new HTTPException(400, { message: `contains works on string, enum and string[] properties, not ${prop.data_type} (${f.property})` });
      }
      // Text property: case-insensitive substring match with LIKE wildcards escaped.
      return sql<boolean>`${column}::text ilike ${`%${escapeLike(f.value)}%`} escape '\\'`;
    }
  }
}

// Body: { filters?: [{ property, op, value? }], limit?, offset? } — all filters are ANDed.
// Same row shape as the GET list route, plus `total` (matches ignoring limit/offset).
// --- create -----------------------------------------------------------------------------------------------------------------

/** JSON Schema for one property's value, from its metadata data_type. */
function valueSchema(prop: PropertyRow): Record<string, unknown> {
  switch (prop.data_type) {
    case "string":
    case "enum":
      return { type: "string" };
    case "number":
      return { type: "number" };
    case "datetime":
      return { type: "string", format: "date-time" };
    case "string[]":
      return { type: "array", items: { type: "string" } };
    case "json":
      // Any JSON value; a required one just may not be null.
      return prop.required ? { not: { type: "null" } } : {};
    default:
      throw new HTTPException(500, { message: `Unsupported data type ${String(prop.data_type)} on ${prop.api_name}` });
  }
}

/**
 * The body must be an object with only this type's properties. A required property must be present and not null, unless its
 * column has a database default (a sequence id, `now()`, ...): then it may be left out and the database fills it in.
 * Optional properties may be null.
 */
function createBodyValidator(meta: TypeMeta, hasDefault: Set<string>) {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const p of meta.properties) {
    const base = valueSchema(p);
    if (p.required) {
      properties[p.api_name] = base;
      if (!hasDefault.has(p.datasource_column)) required.push(p.api_name);
    } else {
      properties[p.api_name] = { anyOf: [base, { type: "null" }] };
    }
  }
  return new Validator({ type: "object", properties, required, additionalProperties: false } as ConstructorParameters<typeof Validator>[0], "2020-12");
}

/** Maps a database error from the insert to a client error; anything unexpected is rethrown (500). */
function insertError(meta: TypeMeta, err: unknown): never {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  const column = typeof err === "object" && err !== null && "column" in err ? String(err.column) : "";
  const prop = meta.properties.find((p) => p.datasource_column === column);
  const name = meta.type.api_name;
  if (code === "23502") {
    throw new HTTPException(400, { message: `Missing required value${prop ? ` for ${prop.api_name}` : ""}` });
  }
  // 428C9 = a value was given for a GENERATED ALWAYS column (e.g. an identity id): the database owns that value.
  if (code === "428C9") throw new HTTPException(400, { message: `A value cannot be set for ${prop ? prop.api_name : "a generated property"}: the database generates it` });
  if (code === "23505") throw new HTTPException(409, { message: `A ${name} with this key already exists` });
  if (code === "23503") throw new HTTPException(422, { message: `A value refers to an object that does not exist` });
  if (code === "23514") throw new HTTPException(400, { message: `A value is not allowed for ${name}` });
  // SQLSTATE class 22 = data exception (e.g. 5.5 for an integer column, out-of-range value).
  if (code.startsWith("22")) throw new HTTPException(400, { message: `A value is not valid for its property` });
  throw err;
}

// POST /api/objects/:type  with the new instance's properties as the JSON body
objects.post("/:type", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  if (!meta.type.edits_enabled) {
    throw new HTTPException(403, { message: `Type ${meta.type.api_name} does not allow edits` });
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Body must be valid JSON" });
  }
  const verdict = createBodyValidator(meta, await columnsWithDefault(meta.type)).validate(body);
  if (!verdict.valid) {
    return c.json(
      { error: "Invalid body", details: verdict.errors.map((e) => ({ path: e.instanceLocation, message: e.error })) },
      400,
    );
  }

  const input = body as Record<string, unknown>;
  const values = meta.properties.filter((p) => Object.hasOwn(input, p.api_name)).map((p) => ({ property: p, value: input[p.api_name] }));

  let created: Instance;
  try {
    created = await insertInstance(meta, values);
  } catch (err) {
    insertError(meta, err);
  }
  return c.json({ objectType: meta.type.api_name, id: created[primaryKey(meta).api_name], properties: created }, 201);
});

objects.post("/:type/query", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  const pk = primaryKey(meta);

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Body must be valid JSON" });
  }
  const verdict = queryBodyValidator.validate(body);
  if (!verdict.valid) {
    return c.json(
      { error: "Invalid query", details: verdict.errors.map((e) => ({ path: e.instanceLocation, message: e.error })) },
      400,
    );
  }
  const { filters = [], limit = DEFAULT_LIMIT, offset = 0 } = body as {
    filters?: { property: string; op: FilterOp; value?: unknown }[];
    limit?: number;
    offset?: number;
  };

  const conditions = filters.map((f) => filterCondition(meta, f));
  const condition = conditions.length === 0 ? sql<boolean>`true` : sql<boolean>`(${sql.join(conditions, sql` and `)})`;

  let rows: Instance[];
  let total: number;
  try {
    [rows, total] = await Promise.all([
      instanceQuery(meta)
        .where(condition)
        .orderBy(orderByColumn(pk.datasource_column))
        .limit(limit)
        .offset(offset)
        .execute() as Promise<Instance[]>,
      countWhere(meta.type, condition),
    ]);
  } catch (err) {
    // SQLSTATE class 22 = data exception (e.g. 5.5 for an integer column, out-of-range value).
    if (typeof err === "object" && err !== null && "code" in err && String(err.code).startsWith("22")) {
      throw new HTTPException(400, { message: "A filter value is not valid for its property" });
    }
    throw err;
  }

  return c.json({ objectType: meta.type.api_name, limit, offset, count: rows.length, total, data: rows });
});
