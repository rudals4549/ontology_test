// `get_object`: fetches one ontology object by type and id, with the objects it links to (one hop, both directions).
// Calls GET ${ONTOLOGY_URL}/api/objects/:type/:id on the ontology server.
//
// `tool` comes from "../../tracing.ts" (not the raw SDK) so that calls to this tool show up in Langfuse.
import { z } from "zod";
import { tool } from "../../tracing.ts";

function ontologyUrl(): string {
  const url = process.env.ONTOLOGY_URL;
  if (!url) throw new Error("ONTOLOGY_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url.replace(/\/+$/, "");
}

const asText = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) });

export const getObject = tool(
  "get_object",
  `Get one ontology object by object type and id. Returns { objectType, properties, links }: all of its properties (including id), plus the objects it is linked to, one hop in both directions. links.outbound and links.inbound are keyed by link name; each entry has { name, targetType, cardinality, data } where data is the linked object (or an array of them).
The type is the api name, case-sensitive (batch, tank, recipe, ...). The id is the domain id, e.g. B-2105 or T-12. Use query_objects first if you only know a property value rather than the id.`,
  {
    type: z.string().min(1).describe("Object type api name, e.g. batch, tank, recipe"),
    id: z.string().min(1).describe("Object id, e.g. B-2105"),
  },
  async ({ type, id }) => {
    try {
      const res = await fetch(`${ontologyUrl()}/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
      const body = await res.text();
      // A 404 (unknown type or id) carries a message the model can act on, so it goes back as a tool error rather than
      // being thrown; the agent can then correct the call or try another id.
      if (!res.ok) return asText(`get_object failed (${res.status}): ${body}`, true);
      return asText(body);
    } catch (err) {
      return asText(`get_object could not reach the ontology server: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  },
);
