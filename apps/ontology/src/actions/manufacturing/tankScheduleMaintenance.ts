import type { ManufacturingMaintenanceLog, ManufacturingTank } from "../../db.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";

/** Tank instance as exposed by the object routes (property api_names). */
export interface TankInstance {
  id: string;
  name: string;
  capacity: number;
  status: string;
  currentTemperature: number | null;
  commissionedAt: Date;
}

/** Maintenance log instance as exposed by the object routes (property api_names). */
export interface MaintenanceLogInstance {
  id: string;
  targetType: string;
  targetId: string;
  type: string;
  status: string;
  plannedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  notes: string | null;
}

export interface TankScheduleMaintenanceParams {
  type: "inspection" | "preventive" | "corrective" | "cleaning";
  /** ISO 8601 date-time string (shape validated by the route). */
  plannedAt: string;
  notes: string;
}

export interface TankScheduleMaintenanceResult {
  tank: TankInstance;
  maintenanceLog: MaintenanceLogInstance;
}

function toTankInstance(row: ManufacturingTank): TankInstance {
  return {
    id: row.id,
    name: row.name,
    capacity: row.capacity,
    status: row.status,
    currentTemperature: row.current_temperature,
    commissionedAt: row.commissioned_at,
  };
}

function toMaintenanceLogInstance(row: ManufacturingMaintenanceLog): MaintenanceLogInstance {
  return {
    id: row.id,
    targetType: row.target_type,
    targetId: row.target_id,
    type: row.type,
    status: row.status,
    plannedAt: row.planned_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    notes: row.notes,
  };
}

const MAX_ID_SUFFIX = 20;

export const tankScheduleMaintenance: ActionHandler<TankInstance, TankScheduleMaintenanceParams, TankScheduleMaintenanceResult> = async (
  tank: TankInstance,
  params: TankScheduleMaintenanceParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "manufacturing") {
    throw new ActionError(400, `tank.scheduleMaintenance only runs against the manufacturing schema, got ${ctx.schema}`);
  }

  if (tank.status === "maintenance") {
    throw new ActionError(409, `Tank ${tank.id} is already in maintenance`);
  }

  const plannedAt = new Date(params.plannedAt);
  if (plannedAt.getTime() <= Date.now()) {
    throw new ActionError(
      422,
      `plannedAt ${plannedAt.toISOString()} must be in the future (now is ${new Date().toISOString()})`,
    );
  }

  return ctx.db.transaction().execute(async (trx) => {
    // Lock the tank row and re-read it, so two concurrent requests cannot both pass the checks below.
    const current = await trx
      .selectFrom("manufacturing.tank")
      .selectAll()
      .where("id", "=", tank.id)
      .forUpdate()
      .executeTakeFirst();
    if (!current) throw new ActionError(404, `Tank ${tank.id} no longer exists`);
    if (current.status === "maintenance") throw new ActionError(409, `Tank ${tank.id} is already in maintenance`);

    // A tank cannot go offline while a batch is fermenting in it.
    const fermenting = await trx
      .selectFrom("manufacturing.batch")
      .select("id")
      .where("assigned_tank_id", "=", tank.id)
      .where("status", "=", "fermenting")
      .orderBy("id")
      .execute();
    if (fermenting.length > 0) {
      throw new ActionError(
        409,
        `Tank ${tank.id} cannot go into maintenance: it has fermenting ${fermenting.length === 1 ? "batch" : "batches"} ${fermenting.map((b) => b.id).join(", ")}`,
      );
    }

    const updatedTank = await trx
      .updateTable("manufacturing.tank")
      .set({ status: "maintenance" })
      .where("id", "=", tank.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    // Log ids are domain ids like the seed's ML-T12-2026-04-25: tank + planned date, with -2, -3, ... if that day is taken.
    const baseId = `ML-${tank.id}-${plannedAt.toISOString().slice(0, 10)}`;
    let logId = baseId;
    for (let n = 2; n <= MAX_ID_SUFFIX + 1; n++) {
      const taken = await trx.selectFrom("manufacturing.maintenance_log").select("id").where("id", "=", logId).executeTakeFirst();
      if (!taken) break;
      if (n > MAX_ID_SUFFIX) throw new ActionError(409, `Too many maintenance logs already planned for ${tank.id} on that day`);
      logId = `${baseId}-${n}`;
    }

    const log = await trx
      .insertInto("manufacturing.maintenance_log")
      .values({
        id: logId,
        target_type: "tank",
        target_id: tank.id,
        type: params.type,
        status: "scheduled",
        planned_at: plannedAt,
        started_at: null,
        completed_at: null,
        notes: params.notes,
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    // Dual snapshot: UUID FKs (survive renames) + api_names (survive deletes).
    await trx
      .withSchema(ctx.schema)
      .insertInto("audit_log")
      .values({
        action_type_id: ctx.actionType.id,
        action_api_name: ctx.actionType.api_name,
        target_type_id: ctx.objectType.id,
        target_type_api_name: ctx.objectType.api_name,
        target_id: tank.id,
        actor: ctx.actor,
        params: { type: params.type, plannedAt: params.plannedAt, notes: params.notes },
        result: {
          maintenanceLogId: log.id,
          previousStatus: current.status,
          status: updatedTank.status,
        },
      })
      .execute();

    return { tank: toTankInstance(updatedTank), maintenanceLog: toMaintenanceLogInstance(log) };
  });
};
