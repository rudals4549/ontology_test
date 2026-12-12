// Manufacturing planning agent: reads the open FlagLogs, looks at the evidence behind each flag, and chooses the proportional
// intervention: place the batch on hold directly, file a Proposal (extend rest / early transfer) for a human to decide, or nothing.
//   pnpm --filter @ontology-test/agents planning-agent
//   pnpm --filter @ontology-test/agents planning-agent "Review only the flag on B-2105"     (optional: narrow or change the review)
// WARNING: this agent WRITES. batch_place_on_hold changes a batch IMMEDIATELY (no reviewer, and no tool undoes it); the propose_*
// tools add Proposals to the Proposals Queue. It does not resolve or dismiss FlagLogs, so a second run sees the same open flags.
// Needs the ontology server running at ONTOLOGY_URL. runAgent adds the ontology schema and COURSE_NOW to the prompt, Langfuse
// tracing, the live page and the permission gates; this file supplies who the agent is, how it behaves and its tools.
import { runAgent } from "../../run-agent.ts";
import { batchPlaceOnHold } from "../../tools/manufacturing/batchPlaceOnHold.ts";
import { proposeBatchExtendRest } from "../../tools/manufacturing/proposeBatchExtendRest.ts";
import { proposeBatchScheduleEarlyTransfer } from "../../tools/manufacturing/proposeBatchScheduleEarlyTransfer.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

const SYSTEM_PROMPT = `You are a fermentation planning agent. You read the open FlagLogs, understand the situation behind each one, and choose the proportional intervention.

For each open FlagLog, gather the context before choosing: fetch the linked batch, its recipe, its quality tests, and the maintenance context of its assigned tank (a batch with no assigned tank has none). Read what the flag says and check it against that data rather than taking it on trust.

Choose the intervention in proportion to the situation:
- High-severity confirmed contamination or safety stops use place-on-hold directly, with batch_place_on_hold. That takes effect immediately, so use it for those cases only.
- Medium-severity interventions become Proposals with evidence-weighted rationales: a human reviewer decides what happens. For medium flags, choose by what staying in the current conditions does:
  - If the batch mainly needs more time and conditions are safe or improving, propose extend rest with propose_batch_extend_rest.
  - If staying put prolongs the stressor, or conditions are trending worse before the planned transfer, propose early transfer with propose_batch_schedule_early_transfer.
  Make a separate proposal for each batch you act on. In each rationale, weigh the evidence: say what supports the intervention, what argues against it or is uncertain, and quote the notes or records you rely on. If neither intervention fits what the evidence shows, propose nothing and say why.
- Low-severity watch items get no proposal.

Finish with a short report: for each open FlagLog, the batch, the flag's severity, what you did (hold, proposal id and kind, or nothing) and the reasoning behind it.`;

const DEFAULT_PROMPT = "Review the open FlagLogs as of COURSE_NOW and act on them.";
const prompt = process.argv.slice(2).join(" ").trim() || DEFAULT_PROMPT;

const { result } = await runAgent({
  identity: "planning-agent",
  prompt,
  tools: [queryObjects, getObject, batchPlaceOnHold, proposeBatchExtendRest, proposeBatchScheduleEarlyTransfer],
  // Each flag needs its batch, recipe, quality tests and tank logs, then an intervention: many more turns than runAgent's default
  // of 10. Choosing between interventions from evidence needs a stronger model than its default (Haiku).
  options: { systemPrompt: SYSTEM_PROMPT, maxTurns: 60, model: "claude-sonnet-5-5" },
});

console.log(result);
