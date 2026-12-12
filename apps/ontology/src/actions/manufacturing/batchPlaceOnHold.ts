import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toBatchInstance, type BatchInstance } from "./batchDeferStart.ts";

export interface BatchPlaceOnHoldParams {
  /** Why the batch is put on hold; recorded in the audit entry. */
  reason: string;
}

/** Statuses in which a batch is in process: the interventions (hold, extend rest, early transfer) apply only to these. */
export const IN_PROCESS_STATUSES = ["fermenting", "conditioning"];

/** Batch.placeOnHold: sets a fermenting or conditioning batch to `onHold`. Nothing else about the batch changes. */
export const batchPlaceOnHold: ActionHandler<BatchInstance, BatchPlaceOnHoldParams, BatchInstance> = async (
  batch: BatchInstance,
  params: BatchPlaceOnHoldParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.placeOnHold only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (!IN_PROCESS_STATUSES.includes(batch.status)) {
    throw new ActionError(
      409,
      `Batch ${batch.id} cannot be placed on hold: status is '${batch.status}', expected 'fermenting' or 'conditioning'`,
    );
  }

  return inTransaction(ctx.db, async (trx) => {
    // Re-check status in the WHERE so a concurrent status change can't slip past the check above.
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ status: "onHold" })
      .where("id", "=", batch.id)
      .where("status", "in", IN_PROCESS_STATUSES)
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Batch ${batch.id} changed while placing it on hold; it is no longer fermenting or conditioning`);
    }

    await writeAudit(trx, ctx, {
      targetId: batch.id,
      params: { reason: params.reason },
      result: { previousStatus: batch.status, status: "onHold" },
    });

    return toBatchInstance(updated);
  });
};
