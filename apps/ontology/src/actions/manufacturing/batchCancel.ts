import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { toBatchInstance, type BatchInstance } from "./batchDeferStart.ts";

export interface BatchCancelParams {
  /** Why the batch is being cancelled; recorded in the audit entry. */
  reason: string;
}

const CANCELLABLE = ["queued", "fermenting"];

export const batchCancel: ActionHandler<BatchInstance, BatchCancelParams, BatchInstance> = async (
  batch: BatchInstance,
  params: BatchCancelParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.cancel only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (!CANCELLABLE.includes(batch.status)) {
    throw new ActionError(
      409,
      `Batch ${batch.id} cannot be cancelled: status is '${batch.status}', expected 'queued' or 'fermenting'`,
    );
  }

  return inTransaction(ctx.db, async (trx) => {
    // Re-check status in the WHERE so a concurrent status change can't slip past the check above.
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ status: "cancelled" })
      .where("id", "=", batch.id)
      .where("status", "in", CANCELLABLE)
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Batch ${batch.id} changed while cancelling; it is no longer queued or fermenting`);
    }

    await writeAudit(trx, ctx, {
      targetId: batch.id,
      params: { reason: params.reason },
      result: { previousStatus: batch.status, status: "cancelled" },
    });

    return toBatchInstance(updated);
  });
};
