import type { ActionHandler } from "./types.ts";
import { batchDeferStart } from "./manufacturing/batchDeferStart.ts";
import { proposalApprove } from "./shared/proposalApprove.ts";
import { proposalEscalate } from "./shared/proposalEscalate.ts";
import { proposalReject } from "./shared/proposalReject.ts";
import { batchExtendRest } from "./manufacturing/batchExtendRest.ts";
import { batchPlaceOnHold } from "./manufacturing/batchPlaceOnHold.ts";
import { batchScheduleEarlyTransfer } from "./manufacturing/batchScheduleEarlyTransfer.ts";
import { batchFlag } from "./manufacturing/batchFlag.ts";
import { batchCancel } from "./manufacturing/batchCancel.ts";
import { tankScheduleMaintenance } from "./manufacturing/tankScheduleMaintenance.ts";

// Keyed by `${objectTypeApiName}.${actionApiName}`. `never` params let each handler keep its own
// precise instance/params types; the route casts once at the dispatch site.
export const actionHandlers: Record<string, ActionHandler<never, never, unknown>> = {
  "batch.deferStart": batchDeferStart,
  "batch.cancel": batchCancel,
  "batch.flag": batchFlag,
  "batch.placeOnHold": batchPlaceOnHold,
  "batch.extendRest": batchExtendRest,
  "batch.scheduleEarlyTransfer": batchScheduleEarlyTransfer,
  "proposal.approve": proposalApprove,
  "proposal.reject": proposalReject,
  "proposal.escalate": proposalEscalate,
  "tank.scheduleMaintenance": tankScheduleMaintenance,
};
