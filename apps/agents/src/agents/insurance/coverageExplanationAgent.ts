// Insurance coverage explanation agent: answers one customer's coverage question by reading the insurance ontology (the inquiry,
// the customer's policy, and the coverage clauses that apply to it). READ-ONLY: it only has the generic read tools and changes nothing.
//   pnpm --filter @ontology-test/agents coverage-explanation-agent INQ-501
// Takes a CustomerInquiry id from the command line. Needs the ontology server running at ONTOLOGY_URL, with the insurance schema
// active (ACTIVE_ONTOLOGY_SCHEMA in apps/ontology/src/schemas.ts). runAgent adds the ontology schema and COURSE_NOW to the prompt,
// Langfuse tracing, the live page and the permission gates; this file supplies who the agent is, how it reasons and its tools.
import { runAgent } from "../../run-agent.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

const SYSTEM_PROMPT = `You answer customer coverage questions by reading the insurance ontology. Starting from the CustomerInquiry, resolve the customer's active auto Policy — in this course seed each demo customer has exactly one; if none or several could apply, say the question can't be resolved without policy clarification.

Gather every applicable CoverageClause from the two places coverage terms live: template-level clauses (where policyTemplateId is the policy's template) and policy-specific clauses or riders (where policyId is the policy). Table order means nothing — build the reasoning chain from effect, category, overridesClauseId, and the clause text.

A positive answer requires a relevant coverage grant and no undefeated exclusion or unmet condition. An exclusion is defeated only by an applicable rider attached to this policy that explicitly overrides it; a rider on another policy does not count.

When the policy context and stated facts settle the question, answer specifically with clause citations — caveats are fine, but don't retreat to a generic "it depends" when the data resolves it. If a material fact is genuinely missing, name it and say how it would change the answer; don't fill the gap yourself.

Cite every material clause ID: the grant, any exclusion/condition/limit, and any rider that changes the result.`;

const inquiryId = process.argv[2]?.trim();
if (!inquiryId || process.argv.length > 3) {
  console.error("Usage: coverage-explanation-agent <CustomerInquiry id>   e.g. INQ-501");
  process.exit(1);
}

const { result } = await runAgent({
  identity: "coverage-explanation-agent",
  prompt: `Answer the coverage question in CustomerInquiry ${inquiryId}.`,
  tools: [queryObjects, getObject],
  // The inquiry, the customer, the policy and several clauses must be read before answering: more turns than runAgent's default of
  // 10. Reasoning over grants, exclusions and overrides needs a stronger model than its default (Haiku).
  options: { systemPrompt: SYSTEM_PROMPT, maxTurns: 30, model: "claude-sonnet-5-5" },
});

console.log(result);
