import { sql, type Kysely, type Selectable } from "kysely";
import type { Database, ManufacturingFlagLog } from "../../db.ts";
import { actorOf, writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toBatchInstance, type BatchInstance } from "./batchDeferStart.ts";

export type FlagSeverity = "low" | "medium" | "high";

/** FlagLog as exposed by the object routes (property api_names). */
export interface FlagLogInstance {
  id: string;
  batchId: string;
  reason: string;
  severity: FlagSeverity;
  status: "open" | "resolved" | "dismissed";
  flaggedBy: string;
  flaggedAt: Date;
  resolvedAt: Date | null;
}

export interface BatchFlagParams {
  reason: string;
  severity: FlagSeverity;
}

export interface BatchFlagResult {
  batch: BatchInstance;
  flagLog: FlagLogInstance;
}

function toFlagLogInstance(row: Selectable<ManufacturingFlagLog>): FlagLogInstance {
  return {
    id: row.id,
    batchId: row.batch_id,
    reason: row.reason,
    severity: row.severity,
    status: row.status,
    flaggedBy: row.flagged_by,
    flaggedAt: row.flagged_at,
    resolvedAt: row.resolved_at,
  };
}

/**
 * The next FlagLog id ("FL-1", "FL-2", ...), made here rather than by a table default so Batch.flag works on any flag_log table, with
 * or without a sequence default on its id. An advisory lock held until the transaction ends makes concurrent flags take turns: without
 * it, two of them could read the same highest number and both insert the same id.
 */
async function nextFlagLogId(trx: Kysely<Database>): Promise<string> {
  await sql`select pg_advisory_xact_lock(hashtext(${"manufacturing.flag_log.id"}))`.execute(trx);
  const row = await trx
    .selectFrom("manufacturing.flag_log")
    .select(sql<number>`coalesce(max(substring(id from 4)::int), 0) + 1`.as("next"))
    .where(sql<boolean>`id ~ ${"^FL-[0-9]+$"}`)
    .executeTakeFirstOrThrow();
  return `FL-${row.next}`;
}

/**
 * Batch.flag: raises an open FlagLog on the batch. It only records the concern: the batch itself is not changed, so any status
 * (queued, fermenting, cancelled, ...) can be flagged.
 */
export const batchFlag: ActionHandler<BatchInstance, BatchFlagParams, BatchFlagResult> = async (
  batch: BatchInstance,
  params: BatchFlagParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.flag only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  return inTransaction(ctx.db, async (trx) => {
    // Share-lock the batch so it cannot be deleted while the flag is being written (flag_log.batch_id references it).
    const current = await trx.selectFrom("manufacturing.batch").selectAll().where("id", "=", batch.id).forShare().executeTakeFirst();
    if (!current) throw new ActionError(404, `Batch ${batch.id} no longer exists`);

    // The id is made by nextFlagLogId, the status comes from the table default ('open'), and the time is the pinned server clock,
    // not the database's now().
    const flag = await trx
      .insertInto("manufacturing.flag_log")
      .values({
        id: await nextFlagLogId(trx),
        batch_id: batch.id,
        reason: params.reason,
        severity: params.severity,
        flagged_by: actorOf(ctx),
        flagged_at: new Date(),
        resolved_at: null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    await writeAudit(trx, ctx, {
      targetId: batch.id,
      params: { reason: params.reason, severity: params.severity },
      result: { flagLogId: flag.id, severity: flag.severity, status: flag.status, batchStatus: current.status },
    });

    return { batch: toBatchInstance(current), flagLog: toFlagLogInstance(flag) };
  });
};
