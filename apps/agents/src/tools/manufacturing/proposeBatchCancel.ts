// `propose_batch_cancel`: files a Proposal to cancel a batch. Nothing is cancelled until a human approves it (Proposal.approve
// runs the batch.cancel action). Creates the proposal through the generic create route.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { courseNow } from "../../courseClock.ts";
import { tool } from "../../tracing.ts";
import { createObject } from "../shared/createObject.ts";

export const PROPOSED_BY = "ingredient-delivery-disruption-agent";

export const proposeBatchCancel = tool(
  "propose_batch_cancel",
  `Propose cancelling a batch. This only FILES A PROPOSAL (status "pending"); the batch is NOT cancelled until a human approves the proposal, and they may reject it. Use it when a batch should be cancelled and say why.
The batch must be "queued" or "fermenting" when the proposal is approved, otherwise approval fails.
Returns { proposalId, status } for the new proposal. If the request is refused, the error says why.`,
  {
    batch_id: z.string().min(1).describe("Id of the batch to cancel, e.g. B-2117"),
    reason: z.string().min(1).describe("The cancellation reason; it is recorded in the audit entry when the proposal is approved"),
    rationale: z.string().min(1).describe("Your case for the proposal, for the human who will decide: what you found and why cancelling is the right call"),
  },
  async ({ batch_id, reason, rationale }) =>
    createObject("propose_batch_cancel", "proposal", () => ({
      type: "batch.cancel", // the exact, case-sensitive handler key
      targetId: batch_id,
      params: { reason }, // only the action's own parameters
      rationale,
      status: "pending",
      proposedBy: PROPOSED_BY,
      proposedAt: courseNow().toISOString(),
    })),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
