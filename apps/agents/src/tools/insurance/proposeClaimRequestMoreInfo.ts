// `propose_claim_request_more_info`: files a Proposal to ask for more information on a claim. Nothing changes until a human approves
// it (Proposal.approve runs the claim.requestMoreInfo action). Creates the proposal through the generic create route.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { courseNow } from "../../courseClock.ts";
import { tool } from "../../tracing.ts";
import { createObject } from "../shared/createObject.ts";

/** Recorded as the proposal's proposedBy: the `identity` of the agent that has this tool (agents/insurance/claimTriageAgent.ts). */
export const CLAIM_TRIAGE_AGENT = "claim-triage-agent";

export const proposeClaimRequestMoreInfo = tool(
  "propose_claim_request_more_info",
  `Propose asking for more information on a claim. This only FILES A PROPOSAL (status "pending"); the claim is NOT changed until a human approves the proposal, and they may reject it.
When approved, the claim's status becomes "pendingReview" and the reason and the requested information are recorded in the audit log. The claim must still have status "filed" at the time of approval, otherwise approval fails.
Returns { proposalId, status } for the new proposal. If the request is refused, the error says why.`,
  {
    claim_id: z.string().min(1).describe("Id of the claim, e.g. CLM-402"),
    reason: z.string().min(1).describe("Why more information is needed; recorded with the claim's action if the proposal is approved"),
    requested_info: z.string().min(1).describe("Exactly what is being asked for, e.g. \"Who was driving at the time of the collision?\""),
    rationale: z.string().min(1).describe("The case for the proposal, for the human who will decide: the evidence and the reasoning"),
  },
  async ({ claim_id, reason, requested_info, rationale }) =>
    createObject("propose_claim_request_more_info", "proposal", () => ({
      type: "claim.requestMoreInfo", // the exact, case-sensitive handler key
      targetId: claim_id,
      params: { reason, requestedInfo: requested_info }, // only the action's own parameters
      rationale,
      status: "pending",
      proposedBy: CLAIM_TRIAGE_AGENT,
      proposedAt: courseNow().toISOString(),
    })),
  { annotations: { readOnlyHint: false, openWorldHint: false } },
);
