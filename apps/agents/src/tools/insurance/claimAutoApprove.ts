// `claim_auto_approve`: approves a filed claim right away. Runs the ontology action claim.autoApprove directly (no proposal).
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";
import { invokeAction } from "../shared/invokeAction.ts";

export const claimAutoApprove = tool(
  "claim_auto_approve",
  `Approve a claim without manual review. This takes effect immediately and is NOT a proposal: no one reviews it first. The claim's status becomes "autoApproved" and the reason, the cited clause ids and the approved amount are recorded in the audit log. It CHANGES DATA, and no available tool reverses it.
The server refuses the approval, and changes nothing, unless ALL of these hold: the claim's status is "filed"; its policy exists and is "active"; the incident date falls within the policy's start and end dates; the claim was filed no more than the policy's reporting window (days) after the incident, and not before it; the documents are complete; the approved amount is positive and no more than the amount claimed; and every cited clause exists, applies to the claim's policy (its template, or the policy itself), and at least one of them has a limit amount of at least the approved amount. When it refuses, the error lists every failed condition.
It does NOT decide whether an exclusion applies to the incident: that is your reasoning, which the reason and the cited clause ids record.
Returns { objectType, id, action, result } where result is the updated claim.`,
  {
    claim_id: z.string().min(1).describe("Id of the claim to approve, e.g. CLM-401"),
    reason: z.string().min(1).describe("Why the claim is approved; recorded in the audit entry"),
    cited_clause_ids: z
      .array(z.string().min(1))
      .min(1)
      .describe("Ids of the coverage clauses the approval rests on, e.g. [\"CL-BASE-COLLISION\"]: the grant and any other clause that bears on the result"),
    approved_amount: z.number().positive().describe("The amount approved: positive, and no more than the amount claimed"),
  },
  async ({ claim_id, reason, cited_clause_ids, approved_amount }) =>
    invokeAction("claim_auto_approve", "claim", claim_id, "autoApprove", {
      reason,
      citedClauseIds: cited_clause_ids,
      approvedAmount: approved_amount,
    }),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
