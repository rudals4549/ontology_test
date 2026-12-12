// `claim_flag_data_issue`: records a data-quality problem on a claim. Runs the ontology action claim.flagDataIssue, which creates an
// open DataIssue and does NOT change the claim.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const claimFlagDataIssue = tool(
  "claim_flag_data_issue",
  `Flag a data-quality problem on a claim: this creates an OPEN DataIssue (a recorded problem) linked to the claim. It does NOT approve, deny or otherwise change the claim: its status and fields stay as they are, and the problem is not fixed. It CHANGES DATA (a new DataIssue and an audit entry), so only flag a problem you have evidence for. Any claim can be flagged, whatever its status.
Returns { objectType, id, action, result } where result holds the claim and the new dataIssue (with its id). If the request is refused, the error says why.`,
  {
    claim_id: z.string().min(1).describe("Id of the claim to flag, e.g. CLM-403"),
    reason: z.string().min(1).describe("What the problem in the data is and the evidence for it: the values that conflict or are missing"),
  },
  async ({ claim_id, reason }) => invokeAction("claim_flag_data_issue", "claim", claim_id, "flagDataIssue", { reason }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
