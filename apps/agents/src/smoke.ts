// Smoke test for the workspace: the Agent SDK resolves and type-checks. Makes no API calls.
//   pnpm smoke
import { query } from "@anthropic-ai/claude-agent-sdk";

console.log(`@anthropic-ai/claude-agent-sdk loaded, query() is a ${typeof query}`);
