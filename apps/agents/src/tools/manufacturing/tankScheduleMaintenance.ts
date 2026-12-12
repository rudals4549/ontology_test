// `tank_schedule_maintenance`: schedules maintenance for a tank and takes it offline. Runs the ontology action tank.scheduleMaintenance.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const MAINTENANCE_TYPES = ["inspection", "preventive", "corrective", "cleaning"] as const;

export const tankScheduleMaintenance = tool(
  "tank_schedule_maintenance",
  `Schedule maintenance for a tank. This TAKES THE TANK OFFLINE: the tank's status is set to "maintenance" immediately, and a maintenance log with status "scheduled" is created with the planned time and notes. It CHANGES DATA and cannot be undone with the available tools; only call it when the user asks for it.
The tank must not have a batch in "fermenting" status (the request is refused and the error names the batch). A tank that is already in maintenance is refused too. plannedAt must be in the future (relative to COURSE_NOW).
Returns { objectType, id, action, result } where result holds the updated tank and the new maintenance log.`,
  {
    tankId: z.string().min(1).describe("Id of the tank, e.g. T-8"),
    type: z.enum(MAINTENANCE_TYPES).describe("Kind of maintenance"),
    plannedAt: z.iso.datetime({ offset: true }).describe("When the maintenance is planned, as an ISO 8601 date-time, e.g. 2026-05-10T08:00:00Z. Must be in the future."),
    notes: z.string().min(1).describe("Short note on what the maintenance is for"),
  },
  async ({ tankId, type, plannedAt, notes }) => invokeAction("tank_schedule_maintenance", "tank", tankId, "scheduleMaintenance", { type, plannedAt, notes }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
