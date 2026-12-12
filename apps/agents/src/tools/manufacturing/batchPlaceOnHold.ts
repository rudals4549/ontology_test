// `batch_place_on_hold`: puts a batch on hold right away. Runs the ontology action batch.placeOnHold directly (no proposal).
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const batchPlaceOnHold = tool(
  "batch_place_on_hold",
  `Place a batch on hold. This takes effect immediately and is NOT a proposal: no one reviews it first. The batch's status becomes "onHold" and the reason is recorded in the audit log. It CHANGES DATA, and no available tool reverses it.
Only a batch whose status is "fermenting" or "conditioning" can be placed on hold; any other status is refused. Nothing else about the batch changes (planned dates and tank stay as they are).
Returns { objectType, id, action, result } where result is the updated batch. If the request is refused, the error says why (wrong status, unknown batch).`,
  {
    batch_id: z.string().min(1).describe("Id of the batch to place on hold, e.g. B-2203"),
    reason: z.string().min(1).describe("Why the batch is being held; it is recorded in the audit entry"),
  },
  async ({ batch_id, reason }) => invokeAction("batch_place_on_hold", "batch", batch_id, "placeOnHold", { reason }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
