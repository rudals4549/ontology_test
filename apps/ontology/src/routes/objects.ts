import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { InstanceSchema } from "../schemas.ts";
import {
  eq,
  inboundIsMany,
  inList,
  instanceQuery,
  loadType,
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
