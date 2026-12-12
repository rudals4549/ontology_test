import type { ActionHandler } from "./types.ts";
import { batchDeferStart } from "./manufacturing/batchDeferStart.ts";

// Keyed by `${objectTypeApiName}.${actionApiName}`. `never` params let each handler keep its own
// precise instance/params types; the route casts once at the dispatch site.
export const actionHandlers: Record<string, ActionHandler<never, never, unknown>> = {
  "batch.deferStart": batchDeferStart,
};
