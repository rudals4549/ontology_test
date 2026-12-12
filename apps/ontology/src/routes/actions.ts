import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { Validator } from "@cfworker/json-schema";
import { db } from "../db.ts";
import { actionHandlers } from "../actions/registry.ts";
import { ActionError, type ActionHandler } from "../actions/types.ts";
import { eq, instanceQuery, loadType, primaryKey, resolveMetaSchema, type Instance } from "../ontology.ts";

export const actions = new Hono();

async function readJsonBody(raw: string): Promise<unknown> {
  if (raw.trim() === "") return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HTTPException(400, { message: "Request body is not valid JSON" });
  }
}

// POST /api/objects/:type/:id/actions/:actionName
actions.post("/:type/:id/actions/:actionName", async (c) => {
  const ms = resolveMetaSchema(c.req.query("schema"));
  const meta = await loadType(ms, c.req.param("type"));
  const id = c.req.param("id");
  const actionName = c.req.param("actionName");

  const actionType = await db
    .withSchema(ms)
    .selectFrom("action_type")
    .selectAll()
    .where("object_type_id", "=", meta.type.id)
    .where("api_name", "=", actionName)
    .executeTakeFirst();
  if (!actionType) {
    throw new HTTPException(404, { message: `Unknown action ${actionName} on ${meta.type.api_name}` });
  }

  // Access check: after the action type is resolved and before anything else about the request is looked at (body, target, handler).
  // Every decision is logged, allowed or denied. The identity is the x-caller-identity header, "system" when there is none.
  const caller = c.req.header("x-caller-identity") || "system";
  const allowedCallers = actionType.allowed_callers;
  const restricted = allowedCallers !== null && allowedCallers.length > 0;
  const allowed = !restricted || allowedCallers.includes(caller);
  await db
    .withSchema(ms)
    .insertInto("access_log")
    .values({
      caller_identity: caller,
      action_type: actionType.api_name,
      target_type: meta.type.api_name,
      target_id: id,
      decision: allowed ? "allowed" : "denied",
      reason: !restricted
        ? "the action has no caller restriction"
        : allowed
          ? `caller is in allowed_callers [${allowedCallers.join(", ")}]`
          : `caller is not in allowed_callers [${allowedCallers.join(", ")}]`,
    })
    .execute(); // not inside the action's transaction: a denial, or an action that fails later, must still leave its row
  if (!allowed) {
    throw new HTTPException(403, { message: `Caller '${caller}' is not allowed to run ${meta.type.api_name}.${actionType.api_name}` });
  }

  const key = `${meta.type.api_name}.${actionType.api_name}`;
  if (!Object.hasOwn(actionHandlers, key)) {
    throw new HTTPException(501, { message: `No handler registered for ${key}` });
  }
  const handler = actionHandlers[key] as ActionHandler<Instance, unknown, unknown>;

  const params = await readJsonBody(await c.req.text());
  const validator = new Validator(actionType.parameter_schema as ConstructorParameters<typeof Validator>[0], "2020-12");
  const verdict = validator.validate(params);
  if (!verdict.valid) {
    return c.json(
      { error: "Invalid parameters", details: verdict.errors.map((e) => ({ path: e.instanceLocation, message: e.error })) },
      400,
    );
  }

  const instance = (await instanceQuery(meta)
    .where(eq(primaryKey(meta).datasource_column, id))
    .executeTakeFirst()) as Instance | undefined;
  if (!instance) throw new HTTPException(404, { message: `${meta.type.api_name} ${id} not found` });

  try {
    const result = await handler(instance, params, {
      db,
      schema: ms,
      actor: c.req.header("x-actor") ?? "anonymous",
      callerIdentity: c.req.header("x-caller-identity") || undefined,
      objectType: meta.type,
      actionType,
    });
    return c.json({ objectType: meta.type.api_name, id, action: actionType.api_name, result });
  } catch (err) {
    if (err instanceof ActionError) throw new HTTPException(err.status, { message: err.message });
    throw err;
  }
});
