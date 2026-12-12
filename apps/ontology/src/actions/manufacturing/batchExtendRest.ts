import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toBatchInstance, type BatchInstance } from "./batchDeferStart.ts";
import { IN_PROCESS_STATUSES } from "./batchPlaceOnHold.ts";

export interface BatchExtendRestParams {
  /** Whole days to add to the batch's planned transfer. */
  additionalDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Batch.extendRest: pushes THIS batch's planned transfer later by `additionalDays`. It changes this one row only: batches queued
 * behind it, or planned into the same tank at the transfer time, are not moved or re-planned (no cascade).
 */
export const batchExtendRest: ActionHandler<BatchInstance, BatchExtendRestParams, BatchInstance> = async (
  batch: BatchInstance,
  params: BatchExtendRestParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.extendRest only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (!IN_PROCESS_STATUSES.includes(batch.status)) {
    throw new ActionError(
      409,
      `Batch ${batch.id} cannot have its rest extended: status is '${batch.status}', expected 'fermenting' or 'conditioning'`,
    );
  }
  if (!batch.plannedTransferAt) {
    throw new ActionError(409, `Batch ${batch.id} has no planned transfer to extend`);
  }

  const previous = batch.plannedTransferAt;
  const next = new Date(previous.getTime() + params.additionalDays * DAY_MS);

  return inTransaction(ctx.db, async (trx) => {
    // Re-check status and the old transfer time in the WHERE so a concurrent change can't slip past the checks above.
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ planned_transfer_at: next })
      .where("id", "=", batch.id)
      .where("status", "in", IN_PROCESS_STATUSES)
      .where("planned_transfer_at", "=", previous)
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Batch ${batch.id} changed while extending its rest; try again`);
    }

    await writeAudit(trx, ctx, {
      targetId: batch.id,
      params: { additionalDays: params.additionalDays },
      result: {
        previousPlannedTransferAt: previous.toISOString(),
        plannedTransferAt: next.toISOString(),
        additionalDays: params.additionalDays,
        otherBatchesChanged: false,
      },
    });

    return toBatchInstance(updated);
  });
};
