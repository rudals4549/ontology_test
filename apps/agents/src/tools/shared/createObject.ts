// Shared by tools that create ontology objects: POST ${ONTOLOGY_URL}/api/objects/:type with the new object's properties
// as the JSON body. The server validates the body against the type's property metadata and returns the created instance.
//
// ONTOLOGY_URL is the variable runAgent's x-caller-identity interceptor watches, so these calls carry the caller's identity.

const asText = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) });

function ontologyUrl(): string {
  const url = process.env.ONTOLOGY_URL;
  if (!url) throw new Error("ONTOLOGY_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url.replace(/\/+$/, "");
}

/**
 * Creates an object (body from `makeBody`) and returns its id, or a tool error. A rejection (400 invalid body, 422 bad reference, ...) carries a
 * message the model can act on, so it comes back as a tool error rather than being thrown.
 */
export async function createObject(toolName: string, type: string, makeBody: () => Record<string, unknown>): Promise<ReturnType<typeof asText>> {
  try {
    const res = await fetch(`${ontologyUrl()}/api/objects/${encodeURIComponent(type)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(makeBody()), // built inside the try: a failure here (e.g. COURSE_NOW unset) becomes a tool error too
    });
    const text = await res.text();
    if (!res.ok) return asText(`${toolName} failed (${res.status}): ${text}`, true);
    const created = JSON.parse(text) as { id?: unknown };
    // The id is text in some schemas ("PR-1") and a number in others (an identity column): both are valid ids.
    if (typeof created.id !== "string" && typeof created.id !== "number") {
      return asText(`${toolName}: the object was created but the server did not return its id: ${text}`, true);
    }
    return asText(JSON.stringify({ proposalId: created.id, status: "pending" }));
  } catch (err) {
    return asText(`${toolName} could not create the object: ${err instanceof Error ? err.message : String(err)}`, true);
  }
}
