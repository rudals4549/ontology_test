// `proposal_approve`: approves a proposal. Runs Proposal.approve directly, which runs the proposed action (e.g. batch.extendRest).
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const proposalApprove = tool(
  "proposal_approve",
  `Approve a proposal. This takes effect immediately and CHANGES DATA: the action the proposal describes (a hold, an extended rest, an early transfer, ...) is run on its target batch, and the proposal becomes "approved". No one reviews it first, and no available tool reverses it.
Works on a proposal whose status is "pending" or "escalated". If the proposed action cannot run (for example the batch's status changed), nothing changes and the proposal stays as it was.
Returns { objectType, id, action, result } where result holds the decided proposal and the action's result. If the request is refused, the error says why.`,
  {
    proposal_id: z.string().min(1).describe("Id of the proposal to approve, e.g. 12"),
    decision_note: z.string().optional().describe("Why it was approved; recorded on the proposal"),
  },
  async ({ proposal_id, decision_note }) =>
    invokeAction("proposal_approve", "proposal", proposal_id, "approve", decision_note ? { decisionNote: decision_note } : {}),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
