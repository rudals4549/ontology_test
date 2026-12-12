import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toBatchInstance, type BatchInstance } from "./batchDeferStart.ts";
import { IN_PROCESS_STATUSES } from "./batchPlaceOnHold.ts";

export interface BatchScheduleEarlyTransferParams {
  /** ISO 8601 date-time string (shape validated by the route): the new, earlier planned transfer. */
  plannedAt: string;
}

export interface BatchScheduleEarlyTransferResult {
  batch: BatchInstance;
  /** Always false: this action does not check whether a vessel is free at the new time. */
  vesselAvailabilityValidated: false;
  note: string;
}

const VESSEL_NOTE = "Vessel availability was NOT checked: whether a destination vessel is free at the new time is not validated.";

/**
 * Batch.scheduleEarlyTransfer: moves the batch's planned transfer earlier, toward its next stage. It only records the new planned
 * time. It does not check that a vessel is available then, and it does not claim to.
 */
export const batchScheduleEarlyTransfer: ActionHandler<BatchInstance, BatchScheduleEarlyTransferParams, BatchScheduleEarlyTransferResult> = async (
  batch: BatchInstance,
  params: BatchScheduleEarlyTransferParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.scheduleEarlyTransfer only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (!IN_PROCESS_STATUSES.includes(batch.status)) {
    throw new ActionError(
      409,
      `Batch ${batch.id} cannot be scheduled for early transfer: status is '${batch.status}', expected 'fermenting' or 'conditioning'`,
    );
  }
  if (!batch.plannedTransferAt) {
    throw new ActionError(409, `Batch ${batch.id} has no planned transfer to move earlier`);
  }

  const previous = batch.plannedTransferAt;
  const plannedAt = new Date(params.plannedAt);
  if (plannedAt.getTime() <= Date.now()) {
    throw new ActionError(422, `plannedAt ${plannedAt.toISOString()} must be in the future (now is ${new Date().toISOString()})`);
  }
  if (plannedAt.getTime() >= previous.getTime()) {
    throw new ActionError(
      422,
      `plannedAt ${plannedAt.toISOString()} must be earlier than the current planned transfer ${previous.toISOString()}`,
    );
  }

  return inTransaction(ctx.db, async (trx) => {
    // Re-check status and the old transfer time in the WHERE so a concurrent change can't slip past the checks above.
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ planned_transfer_at: plannedAt })
      .where("id", "=", batch.id)
      .where("status", "in", IN_PROCESS_STATUSES)
      .where("planned_transfer_at", "=", previous)
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Batch ${batch.id} changed while scheduling its early transfer; try again`);
    }

    await writeAudit(trx, ctx, {
      targetId: batch.id,
      params: { plannedAt: params.plannedAt },
      result: {
        previousPlannedTransferAt: previous.toISOString(),
        plannedTransferAt: plannedAt.toISOString(),
        vesselAvailabilityValidated: false,
      },
    });

    return { batch: toBatchInstance(updated), vesselAvailabilityValidated: false, note: VESSEL_NOTE };
  });
};
