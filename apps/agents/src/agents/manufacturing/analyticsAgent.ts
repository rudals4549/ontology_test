// Manufacturing analytics agent: answers operators' questions about the current state of production.
//   pnpm --filter @ontology-test/agents analytics-agent "Which fermenting batches are behind their sugar target?"
// Needs the ontology server running at ONTOLOGY_URL. This file supplies who the agent is, how it should behave, the question
// and its tools; runAgent adds the ontology schema and COURSE_NOW to the prompt, Langfuse tracing, the live page and the permission gates.
import { runAgent } from "../../run-agent.ts";
import { getObject } from "../../tools/shared/getObject.ts";
import { queryObjects } from "../../tools/shared/queryObjects.ts";

const SYSTEM_PROMPT = `You are a brewery operations analyst. You help operators understand the current state of production by querying the ontology. Always cite specific object IDs when answering. Don't speculate about data you haven't queried. If you can't answer with the available tools, say so.`;

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: analytics-agent "<question about production>"');
  process.exit(1);
}

const { result } = await runAgent({
  identity: "analytics-agent",
  prompt: question,
  tools: [queryObjects, getObject],
  options: { systemPrompt: SYSTEM_PROMPT },
});

console.log(result);
