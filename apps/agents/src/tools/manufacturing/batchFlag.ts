// `batch_flag`: raises a flag on a batch. Runs the ontology action batch.flag, which creates an open FlagLog and does NOT change
// the batch (its status, dates and tank stay as they are).
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const FLAG_SEVERITIES = ["low", "medium", "high"] as const;

export const batchFlag = tool(
  "batch_flag",
  `Raise a flag on a batch: this creates an OPEN FlagLog (a recorded concern) for the batch. It does NOT change the batch: its status, dates and tank stay as they are, and nothing is cancelled, deferred or fixed. It CHANGES DATA (a new FlagLog and an audit entry), so only flag a concern you have evidence for. Any batch can be flagged, whatever its status.
Returns { objectType, id, action, result } where result holds the batch and the new flagLog (with its id). If the request is refused, the error says why.`,
  {
    batch_id: z.string().min(1).describe("Id of the batch to flag, e.g. B-2105"),
    reason: z.string().min(1).describe("What the concern is and the evidence for it: the data points and any quoted notes"),
    severity: z.enum(FLAG_SEVERITIES).describe("How serious the concern is: low, medium or high"),
  },
  async ({ batch_id, reason, severity }) => invokeAction("batch_flag", "batch", batch_id, "flag", { reason, severity }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
