// `propose_batch_defer_start`: files a Proposal to defer a batch's planned start. Nothing changes until a human approves it
// (Proposal.approve runs the batch.deferStart action). Creates the proposal through the generic create route.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { courseNow } from "../../courseClock.ts";
import { tool } from "../../tracing.ts";
import { createObject } from "../shared/createObject.ts";
import { PROPOSED_BY } from "./proposeBatchCancel.ts";

export const proposeBatchDeferStart = tool(
  "propose_batch_defer_start",
  `Propose postponing a batch's planned start. This only FILES A PROPOSAL (status "pending"); the start date is NOT changed until a human approves the proposal, and they may reject it.
The batch must be "queued" and new_planned_start must still be in the future (relative to COURSE_NOW) when the proposal is approved, otherwise approval fails.
Returns { proposalId, status } for the new proposal. If the request is refused, the error says why.`,
  {
    batch_id: z.string().min(1).describe("Id of the batch to defer, e.g. B-2126"),
    new_planned_start: z.iso.datetime({ offset: true }).describe("The proposed new planned start as an ISO 8601 date-time, e.g. 2026-05-10T08:00:00Z"),
    rationale: z.string().min(1).describe("Your case for the proposal, for the human who will decide: what you found and why this date"),
  },
  async ({ batch_id, new_planned_start, rationale }) =>
    createObject("propose_batch_defer_start", "proposal", () => ({
      type: "batch.deferStart", // the exact, case-sensitive handler key
      targetId: batch_id,
      params: { newPlannedStart: new_planned_start }, // only the action's own parameters
      rationale,
      status: "pending",
      proposedBy: PROPOSED_BY,
      proposedAt: courseNow().toISOString(),
    })),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
