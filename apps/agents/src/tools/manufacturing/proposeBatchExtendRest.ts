// `propose_batch_extend_rest`: files a Proposal to push a batch's planned transfer later. Nothing changes until a human approves it
// (Proposal.approve runs the batch.extendRest action). Creates the proposal through the generic create route.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { courseNow } from "../../courseClock.ts";
import { tool } from "../../tracing.ts";
import { createObject } from "../shared/createObject.ts";

/** Recorded as the proposal's proposedBy. */
export const PLANNING_AGENT = "planning-agent";

export const proposeBatchExtendRest = tool(
  "propose_batch_extend_rest",
  `Propose extending a batch's rest: pushing its planned transfer later by a number of days. This only FILES A PROPOSAL (status "pending"); the planned transfer is NOT changed until a human approves the proposal, and they may reject it.
When approved, only this batch's planned transfer moves; other batches are not re-planned. The batch must be "fermenting" or "conditioning" and have a planned transfer at the time of approval, otherwise approval fails.
Returns { proposalId, status } for the new proposal. If the request is refused, the error says why.`,
  {
    batch_id: z.string().min(1).describe("Id of the batch, e.g. B-2105"),
    additional_days: z.number().int().min(1).describe("Whole days to add to the batch's planned transfer, at least 1"),
    rationale: z.string().min(1).describe("The case for the proposal, for the human who will decide: the evidence and the reasoning"),
  },
  async ({ batch_id, additional_days, rationale }) =>
    createObject("propose_batch_extend_rest", "proposal", () => ({
      type: "batch.extendRest", // the exact, case-sensitive handler key
      targetId: batch_id,
      params: { additionalDays: additional_days }, // only the action's own parameters
      rationale,
      status: "pending",
      proposedBy: PLANNING_AGENT,
      proposedAt: courseNow().toISOString(),
    })),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
