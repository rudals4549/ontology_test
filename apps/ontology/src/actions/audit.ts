import type { Kysely } from "kysely";
import type { Database } from "../db.ts";
import type { ActionContext } from "./types.ts";

/** Who an action is attributed to: the calling program's identity if the request carried one, else the x-actor user. */
export function actorOf(ctx: Pick<ActionContext, "callerIdentity" | "actor">): string {
  return ctx.callerIdentity ?? ctx.actor;
}

/**
 * Writes the audit entry for the action in `ctx` (dual snapshot: UUID FKs survive renames, api_names survive deletes).
 * When the action was authorized by a proposal, its id is recorded in params as `authorizedByProposal`.
 */
export async function writeAudit(
  trx: Kysely<Database>,
  ctx: ActionContext,
  entry: { targetId: string; params: Record<string, unknown>; result: Record<string, unknown> },
): Promise<void> {
  await trx
    .withSchema(ctx.schema)
    .insertInto("audit_log")
    .values({
      action_type_id: ctx.actionType.id,
      action_api_name: ctx.actionType.api_name,
      target_type_id: ctx.objectType.id,
      target_type_api_name: ctx.objectType.api_name,
      target_id: entry.targetId,
      actor: actorOf(ctx),
      params: ctx.authorizedByProposal ? { ...entry.params, authorizedByProposal: ctx.authorizedByProposal } : entry.params,
      result: entry.result,
    })
    .execute();
}
