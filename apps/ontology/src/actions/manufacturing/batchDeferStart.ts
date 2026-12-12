import type { ManufacturingBatch } from "../../db.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";

/** Batch instance as exposed by the object routes (property api_names). */
export interface BatchInstance {
  id: string;
  recipeId: string | null;
  targetVolume: number | null;
  status: string;
  plannedStart: Date | null;
  plannedTransferAt: Date | null;
  currentSugarLevel: number | null;
  currentTemperature: number | null;
  daysFermenting: number | null;
  assignedTankId: string | null;
  assignedOperatorId: string | null;
  lastOperatorNote: string | null;
}

export interface BatchDeferStartParams {
  /** ISO 8601 date-time string (shape validated by the route). */
  newPlannedStart: string;
}

function toBatchInstance(row: ManufacturingBatch): BatchInstance {
  return {
    id: row.id,
    recipeId: row.recipe_id,
    targetVolume: row.target_volume,
    status: row.status,
    plannedStart: row.planned_start,
    plannedTransferAt: row.planned_transfer_at,
    currentSugarLevel: row.current_sugar_level,
    currentTemperature: row.current_temperature,
    daysFermenting: row.days_fermenting,
    assignedTankId: row.assigned_tank_id,
    assignedOperatorId: row.assigned_operator_id,
    lastOperatorNote: row.last_operator_note,
  };
}

export const batchDeferStart: ActionHandler<BatchInstance, BatchDeferStartParams, BatchInstance> = async (
  batch: BatchInstance,
  params: BatchDeferStartParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `batch.deferStart only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (batch.status !== "queued") {
    throw new ActionError(409, `Batch ${batch.id} cannot be deferred: status is '${batch.status}', expected 'queued'`);
  }

  const newPlannedStart = new Date(params.newPlannedStart);
  if (newPlannedStart.getTime() <= Date.now()) {
    throw new ActionError(
      422,
      `newPlannedStart ${newPlannedStart.toISOString()} must be in the future (now is ${new Date().toISOString()})`,
    );
  }

  return ctx.db.transaction().execute(async (trx) => {
    // Re-check status in the WHERE so a concurrent status change can't slip past the check above.
    const updated = await trx
      .updateTable("manufacturing.batch")
      .set({ planned_start: newPlannedStart })
      .where("id", "=", batch.id)
      .where("status", "=", "queued")
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Batch ${batch.id} changed while deferring; it is no longer 'queued'`);
    }

    // Dual snapshot: UUID FKs (survive renames) + api_names (survive deletes).
    await trx
      .withSchema(ctx.schema)
      .insertInto("audit_log")
      .values({
        action_type_id: ctx.actionType.id,
        action_api_name: ctx.actionType.api_name,
        target_type_id: ctx.objectType.id,
        target_type_api_name: ctx.objectType.api_name,
        target_id: batch.id,
        actor: ctx.actor,
        params: { newPlannedStart: params.newPlannedStart },
        result: {
          previousPlannedStart: batch.plannedStart?.toISOString() ?? null,
          plannedStart: newPlannedStart.toISOString(),
        },
      })
      .execute();

    return toBatchInstance(updated);
  });
};
