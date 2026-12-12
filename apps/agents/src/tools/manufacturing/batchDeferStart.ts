// `batch_defer_start`: postpones a queued batch's planned start. Runs the ontology action batch.deferStart.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const batchDeferStart = tool(
  "batch_defer_start",
  `Postpone the planned start date of a batch. This CHANGES DATA (it is recorded in the audit log); only call it when the user asks for a batch to be deferred.
Only a batch whose status is "queued" can be deferred; any other status is refused. newPlannedStart must be in the future (relative to COURSE_NOW).
Returns { objectType, id, action, result } where result is the updated batch. If the request is refused, the error says why (wrong status, date not in the future, unknown batch).`,
  {
    batchId: z.string().min(1).describe("Id of the batch to defer, e.g. B-2117"),
    newPlannedStart: z.iso.datetime({ offset: true }).describe("The new planned start as an ISO 8601 date-time, e.g. 2026-05-10T08:00:00Z. Must be in the future."),
  },
  async ({ batchId, newPlannedStart }) => invokeAction("batch_defer_start", "batch", batchId, "deferStart", { newPlannedStart }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
