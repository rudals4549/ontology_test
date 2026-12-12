// `proposal_reject`: rejects a proposal. Runs Proposal.reject directly; the proposed action is never run.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const proposalReject = tool(
  "proposal_reject",
  `Reject a proposal. This takes effect immediately: the proposal becomes "rejected" and the action it describes is never run, so the target batch is not changed. No available tool reopens a rejected proposal.
Works on a proposal whose status is "pending" or "escalated".
Returns { objectType, id, action, result } where result is the decided proposal. If the request is refused, the error says why.`,
  {
    proposal_id: z.string().min(1).describe("Id of the proposal to reject, e.g. 12"),
    decision_note: z.string().optional().describe("Why it was rejected; recorded on the proposal"),
  },
  async ({ proposal_id, decision_note }) =>
    invokeAction("proposal_reject", "proposal", proposal_id, "reject", decision_note ? { decisionNote: decision_note } : {}),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
