// `query_objects`: lets an agent look up ontology objects with structured filters.
// Calls POST ${HONO_URL}/api/objects/:type/query on the ontology server; the server builds the SQL,
// the agent only ever supplies the type, property names and values.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";

export const FILTER_OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "in", "contains", "isNull", "isNotNull"] as const;

const filterSchema = z.object({
  property: z.string().describe("Property api name of the object type, e.g. status"),
  op: z.enum(FILTER_OPS),
  value: z
    .union([z.string(), z.number(), z.array(z.union([z.string(), z.number()]))])
    .optional()
    .describe("Omit for isNull / isNotNull. An array for `in`; a single string or number for every other operator."),
});

export type ObjectFilter = z.infer<typeof filterSchema>;

const DESCRIPTION = `Query instances of an ontology object type, with optional filters. All filters must match (AND).
Operators:
- eq / neq: equal / not equal (neq also matches rows where the property is empty)
- gt / gte / lt / lte: compare number or datetime properties (datetime as an ISO string such as 2026-04-30T09:00:00Z)
- in: value is an array; matches any of them
- contains: case-insensitive substring on string/enum properties; on a string[] property, true when one element equals the value
- isNull / isNotNull: property is empty / not empty (no value)
Returns { objectType, count, total, data }: "count" rows are returned out of "total" matches. If total > count, narrow the filters or raise limit.`;

function honoUrl(): string {
  const url = process.env.HONO_URL;
  if (!url) throw new Error("HONO_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url.replace(/\/+$/, "");
}

const asText = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) });

export const queryObjects = tool(
  "query_objects",
  DESCRIPTION,
  {
    type: z.string().min(1).describe("Object type api name, e.g. batch, tank, recipe, maintenanceLog"),
    filters: z.array(filterSchema).optional().describe("Conditions that must all hold. Omit to list without filtering."),
    limit: z.number().int().min(1).max(200).optional().describe("Maximum rows to return (default 50, at most 200)"),
  },
  async ({ type, filters, limit }) => {
    try {
      const res = await fetch(`${honoUrl()}/api/objects/${encodeURIComponent(type)}/query`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filters: filters ?? [], ...(limit !== undefined ? { limit } : {}) }),
      });
      const body = await res.text();
      // A 4xx carries a message the model can act on (e.g. "Unknown property filter: x"), so hand it back as a tool error
      // instead of throwing; the agent can then fix the call and retry.
      if (!res.ok) return asText(`query_objects failed (${res.status}): ${body}`, true);
      return asText(body);
    } catch (err) {
      return asText(`query_objects could not reach the ontology server: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  },
);
