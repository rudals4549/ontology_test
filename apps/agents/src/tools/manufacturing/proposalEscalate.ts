// `proposal_escalate`: hands a pending proposal to a human. Runs Proposal.escalate directly; the proposed action is not run.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const proposalEscalate = tool(
  "proposal_escalate",
  `Escalate a proposal to a human reviewer. The proposal's status becomes "escalated" and the note is recorded. The proposed action is NOT run and the target batch is not changed. The proposal stays open: a human can still approve or reject it later.
Only a proposal whose status is "pending" can be escalated; one already escalated, approved or rejected is refused.
Returns { objectType, id, action, result } where result is the escalated proposal. If the request is refused, the error says why.`,
  {
    proposal_id: z.string().min(1).describe("Id of the proposal to escalate, e.g. 12"),
    note: z.string().min(1).describe("What the human needs to know: which assumption or claim is unsupported, and why"),
  },
  async ({ proposal_id, note }) => invokeAction("proposal_escalate", "proposal", proposal_id, "escalate", { note }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
