// Manufacturing shift report agent: reads an operator's shift handover note and turns the actionable items into ontology actions.
//   pnpm --filter @ontology-test/agents shift-report-agent
// WARNING: this agent WRITES. It can defer batches and take tanks offline (batch_defer_start, tank_schedule_maintenance), and
// those changes persist in the database. The shift note is hardcoded below, so every run acts on it again.
// Needs the ontology server running at ONTOLOGY_URL. runAgent adds the ontology schema and COURSE_NOW to the prompt, Langfuse
// tracing, the live page and the permission gates; this file supplies who the agent is, how it behaves, the note and its tools.
import { runAgent } from "../../run-agent.ts";
import { batchDeferStart } from "../../tools/manufacturing/batchDeferStart.ts";
import { tankScheduleMaintenance } from "../../tools/manufacturing/tankScheduleMaintenance.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

const SYSTEM_PROMPT = `You are a shift report processor. You receive operator shift handover notes and translate actionable items into ontology actions. You act only through the tools available to you — you have no way to notify people, leave notes for another shift, or flag an item for later; if something needs to happen, it happens through a tool call or it does not happen at all. For each item, determine whether it is actionable. If it is, query the ontology to understand the current state, then invoke the appropriate action. Acknowledge non-actionable items without acting on them. Always explain your reasoning for each item, and reason through the impact of each action on the full schedule. Act on the consequences you identify.`;

const SHIFT_NOTE = `End of shift report — Park Kyungwon, 2026-04-30 evening shift:
T-7 pressure readings were fluctuating all afternoon. I manually adjusted twice but it kept drifting. Recommend taking it offline for inspection before we run B-2120 tomorrow.
Hop delivery for the next Lager run (B-2126) slipped — supplier says about a week out. Probably want to push that start back.
T-3 is fine, B-2134 still fermenting on track. Nothing to report.`;

const { result } = await runAgent({
  identity: "shift-report-agent",
  prompt: SHIFT_NOTE,
  tools: [queryObjects, getObject, batchDeferStart, tankScheduleMaintenance],
  // Several lookups plus one action per consequence can take more turns than runAgent's default of 10. Planning follow-up
  // actions across the whole schedule needs a stronger model than runAgent's default (Haiku skipped the follow-ups).
  options: { systemPrompt: SYSTEM_PROMPT, maxTurns: 25, model: "claude-sonnet-5-5" },
});

console.log(result);
