import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { Validator } from "@cfworker/json-schema";
import { db } from "../db.ts";
import { countInstances, loadType, resolveMetaSchema } from "../ontology.ts";

export const meta = new Hono();

// GET /api/objects/meta/types
meta.get("/types", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const types = await db.withSchema(ms).selectFrom("object_type").selectAll().orderBy("api_name").execute();
  const data = await Promise.all(types.map(async (t) => ({ ...t, instance_count: await countInstances(t) })));
  return c.json({ data });
});

// PATCH /api/objects/meta/types/:type — edit the display name and/or description
const patchValidator = new Validator(
  {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1, maxLength: 200 },
      description: { type: ["string", "null"], maxLength: 2000 },
    },
    additionalProperties: false,
    minProperties: 1,
  },
  "2020-12",
);

meta.patch("/types/:type", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Request body is not valid JSON" });
  }
  const verdict = patchValidator.validate(body);
  if (!verdict.valid) {
    return c.json(
      { error: "Invalid body", details: verdict.errors.map((e) => ({ path: e.instanceLocation, message: e.error })) },
      400,
    );
  }

  const { name, description } = body as { name?: string; description?: string | null };
  const patch: { name?: string; description?: string | null } = {};
  if (name !== undefined) {
    if (name.trim() === "") throw new HTTPException(400, { message: "name must not be blank" });
    patch.name = name.trim();
  }
  if (description !== undefined) {
    // blank description clears it
    patch.description = description === null || description.trim() === "" ? null : description.trim();
  }

  const updated = await db
    .withSchema(ms)
    .updateTable("object_type")
    .set(patch)
    .where("api_name", "=", c.req.param("type"))
    .returningAll()
    .executeTakeFirst();
  if (!updated) throw new HTTPException(404, { message: `Unknown object type: ${c.req.param("type")}` });

  return c.json({ objectType: { ...updated, instance_count: await countInstances(updated) } });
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

  return c.json({
    objectType: { ...type, instance_count: await countInstances(type) },
    properties,
    links: { outbound, inbound },
    actions,
  });
});
