// Example agent: answers questions about the manufacturing ontology.
//   pnpm --filter @ontology-test/agents ontology-agent "Which batches are fermenting?"
// Needs the ontology server running at ONTOLOGY_URL. Everything else (tracing, live page, date and schema in the
// prompt, locked-down toolbox) comes from runAgent; the tools are the ones passed in here.
import { runAgent } from "./run-agent.ts";
import { getObject } from "./tools/shared/getObject.ts";
import { queryObjects } from "./tools/shared/queryObjects.ts";

const question = process.argv.slice(2).join(" ").trim() || "How many batches are fermenting, and which tanks are they in?";

const { result } = await runAgent({
  identity: "ontology-agent",
  prompt: question,
  tools: [queryObjects, getObject],
  options: {
    systemPrompt:
      "You answer questions about a brewery's manufacturing data using the ontology tools. Use the tools to look data up; never guess. Filter on the server with query_objects instead of fetching everything. Answer briefly.",
  },
});

console.log(result);
