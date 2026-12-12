import { Hono } from "hono";
import { db } from "../db.ts";
import { loadType, resolveMetaSchema } from "../ontology.ts";

export const meta = new Hono();

// GET /api/objects/meta/types
meta.get("/types", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const types = await db.withSchema(ms).selectFrom("object_type").selectAll().orderBy("api_name").execute();
  return c.json({ data: types });
});

// GET /api/objects/meta/types/:type
meta.get("/types/:type", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const { type, properties } = await loadType(ms, c.req.param("type"));
  const q = db.withSchema(ms);

  const [outbound, inbound, actions] = await Promise.all([
    q
      .selectFrom("link")
      .innerJoin("object_type as target", "target.id", "link.target_type_id")
      .innerJoin("property as via", "via.id", "link.via_property_id")
      .selectAll("link")
      .select(["target.api_name as target_type_api_name", "via.api_name as via_property_api_name"])
      .where("link.source_type_id", "=", type.id)
      .orderBy("link.api_name")
      .execute(),
    q
      .selectFrom("link")
      .innerJoin("object_type as source", "source.id", "link.source_type_id")
      .innerJoin("property as via", "via.id", "link.via_property_id")
      .selectAll("link")
      .select(["source.api_name as source_type_api_name", "via.api_name as via_property_api_name"])
      .where("link.target_type_id", "=", type.id)
      .orderBy("link.inverse_api_name")
      .execute(),
    q.selectFrom("action_type").selectAll().where("object_type_id", "=", type.id).orderBy("api_name").execute(),
  ]);

  return c.json({ objectType: type, properties, links: { outbound, inbound }, actions });
});
