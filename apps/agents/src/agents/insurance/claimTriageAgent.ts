// Insurance claim triage agent: reads the filed claims, decides what each one needs and does it: auto-approves a clear-cut claim,
// proposes claim.requestMoreInfo when a material fact is missing, or flags a data issue on a broken claim.
//   pnpm --filter @ontology-test/agents claim-triage-agent
// WARNING: this agent WRITES. claim_auto_approve changes a claim IMMEDIATELY (no reviewer, and no tool undoes it); claim_flag_data_issue
// adds an open DataIssue; propose_claim_request_more_info adds a Proposal for a human. A second run acts on the same claims again
// (a claim it already approved is refused, but it would add another DataIssue or Proposal).
// The three demo claims are hardcoded below. Needs the ontology server running at ONTOLOGY_URL, with the insurance schema active
// (ACTIVE_ONTOLOGY_SCHEMA in apps/ontology/src/schemas.ts). runAgent adds the ontology schema and COURSE_NOW to the prompt, Langfuse
// tracing, the live page and the permission gates; this file supplies who the agent is, how it reasons and its tools.
import { runAgent } from "../../run-agent.ts";
import { claimAutoApprove } from "../../tools/insurance/claimAutoApprove.ts";
import { claimFlagDataIssue } from "../../tools/insurance/claimFlagDataIssue.ts";
import { proposeClaimRequestMoreInfo } from "../../tools/insurance/proposeClaimRequestMoreInfo.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

/** The draft's opening, as written, followed by the decision rules. */
const SYSTEM_PROMPT = `You are a claim triage agent. Read filed auto claims, inspect the policy and coverage context, and triage each claim. Auto-approve clear-cut claims, propose borderline claims for adjuster review, and flag broken data. Explain your reasoning.

Auto-approve only when all of these are true:
1. the claim, customer, and policy exist;
2. the policy was active on the incident date;
3. coverage is affirmatively established through the clause chain;
4. no undefeated exclusion applies;
5. filedDate - incidentDate is within policy.reportingWindowDays;
6. documentsComplete is true;
7. approvedAmount is within a cited clause's limit;
8. the narrative states the facts needed to decide coverage.

If driver identity is material and unresolved, do not approve. Propose \`claim.requestMoreInfo\` with the specific missing fact.

If the claim has a broken core reference, such as a nonexistent policy, call \`claim.flagDataIssue\` and stop. Do not approve and do not create an ordinary claim-decision proposal.

Do not auto-deny. If a claim is clearly excluded, explain that denial would be a human-mediated action, not a direct auto-action.`;

/** The demo claims to triage. */
const CLAIM_IDS = ["CLM-401", "CLM-402", "CLM-403"];

// What to do now and the reasoning style live in the task, so the system prompt above stays as written.
const PROMPT = `Triage these filed claims: ${CLAIM_IDS.join(", ")}.

For each claim, take the action the rules call for with your tools: claim_auto_approve (with the approved amount and the clause ids you cite), propose_claim_request_more_info (with the specific missing fact), or claim_flag_data_issue (with the reason). If a claim looks clearly excluded, take no action: say that denial is for a human.

Reason through the coverage chain, the way you would explain a coverage question: the coverage grant, then any applicable exclusion, then any rider on this claim's own policy that explicitly overrides that exclusion. Cite the clause ids. Table order means nothing.

Finish with a short report: for each claim, the outcome, the action you took (and its result), and the reasoning, going through each auto-approval condition that matters.`;

const { result } = await runAgent({
  identity: "claim-triage-agent",
  prompt: PROMPT,
  tools: [queryObjects, getObject, claimAutoApprove, proposeClaimRequestMoreInfo, claimFlagDataIssue],
  // Three claims, each needing its policy and clauses read before a decision: more turns than runAgent's default of 10. Reasoning over
  // grants, exclusions and overrides needs a stronger model than its default (Haiku).
  options: { systemPrompt: SYSTEM_PROMPT, maxTurns: 40, model: "claude-sonnet-5-5" },
});

console.log(result);
