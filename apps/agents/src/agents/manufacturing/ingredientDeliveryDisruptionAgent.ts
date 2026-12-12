// Manufacturing ingredient delivery disruption agent: reads a supplier's disruption notice and, for each upcoming batch that
// depends on the delayed ingredient, files a PROPOSAL to cancel it or defer it (or leaves it alone).
//   pnpm --filter @ontology-test/agents ingredient-delivery-disruption-agent
// The agent never changes a batch itself: its propose_* tools only create Proposals (status "pending") that a human reviewer
// approves or rejects in the Proposals Queue. It does write to the database though: every run files new proposals, and the
// notice is hardcoded below, so every run files them again.
// Needs the ontology server running at ONTOLOGY_URL. runAgent adds the ontology schema and COURSE_NOW to the prompt, Langfuse
// tracing, the live page and the permission gates; this file supplies who the agent is, how it behaves, the notice and its tools.
import { runAgent } from "../../run-agent.ts";
import { proposeBatchCancel } from "../../tools/manufacturing/proposeBatchCancel.ts";
import { proposeBatchDeferStart } from "../../tools/manufacturing/proposeBatchDeferStart.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

const SYSTEM_PROMPT = `You are an ingredient delivery disruption agent. When an ingredient's delivery is delayed, you work through the upcoming batches that depend on it and decide, for each one, whether it should be cancelled, deferred until supply recovers, or left as planned. Before deciding on a batch, query the ontology to understand its state — its recipe, how central the delayed ingredient is to it, its volume, and how far along it is. You act only by creating proposals through your propose_* tools. You do not approve, reject, or carry out actions yourself; creating a proposal is where your work ends, and a human reviewer decides what actually happens. Make a separate proposal for each batch you want to act on, and explain your reasoning in each. Leave a batch alone when no action is warranted.`;

const NOTICE = `Supplier notification: Your Citra order due this week has been disrupted by a short harvest allocation. We can confirm a partial shipment enough for roughly one 150 hL brew, arriving May 15. The remainder of the order cannot be confirmed this contract year; we will notify you if allocation opens up, but we cannot commit to a date.`;

const { result } = await runAgent({
  identity: "ingredient-delivery-disruption-agent",
  prompt: NOTICE,
  tools: [queryObjects, getObject, proposeBatchCancel, proposeBatchDeferStart],
  // Several lookups plus one proposal per batch can take more turns than runAgent's default of 10. Weighing batches against
  // a limited supply needs a stronger model than runAgent's default (Haiku skipped follow-ups in the shift report agent).
  options: { systemPrompt: SYSTEM_PROMPT, maxTurns: 25, model: "claude-sonnet-5-5" },
});

console.log(result);
