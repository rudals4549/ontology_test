// One agent run = one Langfuse trace. Wraps a unit of agent work so that the trace gets a stable name,
// a readable input/output, and the attributes used for filtering (session, tags, metadata).

import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { randomUUID } from "node:crypto";

export interface TracedRunOptions {
  /** Stable, verb-first name of the operation (`investigate-batch`, not `investigate-B-2105`). */
  name: string;
  /** What a reviewer should see as the trace input: the task, not the call arguments or config. */
  input: unknown;
  /** Ties several runs of one conversation or job together. A fresh id is generated if omitted. */
  sessionId?: string;
  /** Low-cardinality labels for filtering and dashboards, e.g. the feature. */
  tags?: string[];
  /** Run-specific values (ids, versions). String values only, 200 characters at most. */
  metadata?: Record<string, string>;
}

/**
 * Runs `fn` inside a root `agent` observation. Everything the instrumented Agent SDK emits inside `fn`
 * (model calls, tool calls, subagents) nests under it. `fn` returns the final output, which becomes the trace output.
 */
export async function runTraced<T>(options: TracedRunOptions, fn: () => Promise<T>): Promise<{ result: T; traceId: string }> {
  return startActiveObservation(
    options.name,
    async (root) => {
      root.update({ input: options.input });
      try {
        const result = await propagateAttributes(
          {
            sessionId: options.sessionId ?? randomUUID(),
            tags: options.tags,
            metadata: options.metadata,
          },
          fn,
        );
        root.update({ output: result });
        return { result, traceId: root.traceId };
      } catch (err) {
        root.update({ level: "ERROR", statusMessage: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    },
    { asType: "agent" },
  );
}
