import type { ActionHandler } from "./types.ts";
import { batchDeferStart } from "./manufacturing/batchDeferStart.ts";
import { proposalApprove } from "./shared/proposalApprove.ts";
import { proposalReject } from "./shared/proposalReject.ts";
import { batchCancel } from "./manufacturing/batchCancel.ts";
import { tankScheduleMaintenance } from "./manufacturing/tankScheduleMaintenance.ts";

// Keyed by `${objectTypeApiName}.${actionApiName}`. `never` params let each handler keep its own
// precise instance/params types; the route casts once at the dispatch site.
export const actionHandlers: Record<string, ActionHandler<never, never, unknown>> = {
  "batch.deferStart": batchDeferStart,
  "batch.cancel": batchCancel,
  "proposal.approve": proposalApprove,
  "proposal.reject": proposalReject,
  "tank.scheduleMaintenance": tankScheduleMaintenance,
};
