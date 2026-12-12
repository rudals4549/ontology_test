// Shared by the tools that run ontology actions: POST ${ONTOLOGY_URL}/api/objects/:type/:id/actions/:action
// with the action's parameters as the JSON body. The server validates the body against the action's parameter_schema
// and runs the action's handler (see apps/ontology/src/actions).
//
// ONTOLOGY_URL is the variable runAgent's x-caller-identity interceptor watches, so these calls carry the caller's identity.

const asText = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) });

function ontologyUrl(): string {
  const url = process.env.ONTOLOGY_URL;
  if (!url) throw new Error("ONTOLOGY_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url.replace(/\/+$/, "");
}

/**
 * Runs an action and returns the tool result. A refusal (e.g. 409 "Tank T-12 cannot go into maintenance: it has fermenting
 * batch B-2105") carries a message the model can act on, so it comes back as a tool error rather than being thrown.
 */
export async function invokeAction(toolName: string, type: string, id: string, action: string, params: Record<string, unknown>) {
  try {
    const res = await fetch(
      `${ontologyUrl()}/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}/actions/${encodeURIComponent(action)}`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params) },
    );
    const body = await res.text();
    if (!res.ok) return asText(`${toolName} failed (${res.status}): ${body}`, true);
    return asText(body);
  } catch (err) {
    return asText(`${toolName} could not reach the ontology server: ${err instanceof Error ? err.message : String(err)}`, true);
  }
}
