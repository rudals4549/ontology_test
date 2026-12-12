// `propose_batch_schedule_early_transfer`: files a Proposal to move a batch's planned transfer earlier. Nothing changes until a human
// approves it (Proposal.approve runs the batch.scheduleEarlyTransfer action). Creates the proposal through the generic create route.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { courseNow } from "../../courseClock.ts";
import { tool } from "../../tracing.ts";
import { createObject } from "../shared/createObject.ts";
import { PLANNING_AGENT } from "./proposeBatchExtendRest.ts";

export const proposeBatchScheduleEarlyTransfer = tool(
  "propose_batch_schedule_early_transfer",
  `Propose moving a batch's planned transfer earlier, toward its next stage. Use it when staying in the batch's current conditions is itself the risk. This only FILES A PROPOSAL (status "pending"); the planned transfer is NOT changed until a human approves the proposal, and they may reject it.
When approved, only the batch's planned transfer time is updated. It does NOT check whether a vessel is available at the new time; that is not validated.
planned_at must be earlier than the batch's current planned transfer and still in the future (relative to COURSE_NOW) at the time of approval. The batch must be "fermenting" or "conditioning" and have a planned transfer, otherwise approval fails.
Returns { proposalId, status } for the new proposal. If the request is refused, the error says why.`,
  {
    batch_id: z.string().min(1).describe("Id of the batch, e.g. B-2203"),
    planned_at: z.iso.datetime({ offset: true }).describe("The proposed earlier planned transfer as an ISO 8601 date-time, e.g. 2026-05-02T08:00:00Z"),
    rationale: z.string().min(1).describe("The case for the proposal, for the human who will decide: the evidence and the reasoning"),
  },
  async ({ batch_id, planned_at, rationale }) =>
    createObject("propose_batch_schedule_early_transfer", "proposal", () => ({
      type: "batch.scheduleEarlyTransfer", // the exact, case-sensitive handler key
      targetId: batch_id,
      params: { plannedAt: planned_at }, // only the action's own parameters
      rationale,
      status: "pending",
      proposedBy: PLANNING_AGENT,
      proposedAt: courseNow().toISOString(),
    })),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
