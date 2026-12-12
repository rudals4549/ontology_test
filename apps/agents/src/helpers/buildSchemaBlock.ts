// Turns the ontology's metadata into a readable text description for an agent's system prompt, so the agent knows the
// real type names, property names, links and actions up front instead of guessing them. For every object type:
// name, description, properties with their data types, links with their target types, and available actions.
// Reads GET ${ONTOLOGY_URL}/api/objects/meta/types (the list) and /meta/types/:type (properties, links, actions per type).
// Returns plain text; runAgent wraps it in <ontology-schema> tags when it builds the system prompt.

interface TypeSummary {
  api_name: string;
  name: string;
  description: string | null;
  instance_count: number | null;
}

interface Bundle {
  objectType: TypeSummary;
  properties: { api_name: string; name: string; data_type: string; required: boolean; is_primary_key: boolean }[];
  links: {
    outbound: { api_name: string; target_type_api_name: string; cardinality: string }[];
    inbound: { inverse_api_name: string; source_type_api_name: string; cardinality: string }[];
  };
  actions: { api_name: string; name: string; description: string | null }[];
}

function baseUrl(): string {
  const url = process.env.ONTOLOGY_URL;
  if (!url) throw new Error("ONTOLOGY_URL is not set (the base URL of the ontology server, e.g. http://localhost:3000)");
  return url.replace(/\/+$/, "");
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`);
  if (!res.ok) throw new Error(`Ontology schema request failed: GET ${path} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

const many = (cardinality: string, side: "outbound" | "inbound") =>
  side === "outbound" ? cardinality === "one_to_many" || cardinality === "many_to_many" : cardinality === "many_to_one" || cardinality === "many_to_many";

function describeType(b: Bundle): string {
  const t = b.objectType;
  const lines = [`### ${t.api_name} — ${t.name}${t.instance_count !== null ? ` (${t.instance_count} objects)` : ""}`];
  if (t.description) lines.push(t.description);
  lines.push(
    "Properties: " +
      b.properties
        .map((p) => `${p.api_name} (${p.data_type}${p.is_primary_key ? ", primary key" : ""}${p.required ? ", required" : ""})`)
        .join(", "),
  );
  const links = [
    ...b.links.outbound.map((l) => `${l.api_name} → ${l.target_type_api_name} (${many(l.cardinality, "outbound") ? "many" : "one"})`),
    ...b.links.inbound.map((l) => `${l.inverse_api_name} ← ${l.source_type_api_name} (${many(l.cardinality, "inbound") ? "many" : "one"})`),
  ];
  if (links.length > 0) lines.push(`Links: ${links.join("; ")}`);
  if (b.actions.length > 0) lines.push(`Actions: ${b.actions.map((a) => `${a.api_name}${a.description ? ` (${a.description})` : ""}`).join("; ")}`);
  return lines.join("\n");
}

/** The ontology schema as a prompt-ready Markdown block. Throws if the ontology server cannot be reached. */
export async function buildSchemaBlock(): Promise<string> {
  const { data: types } = await getJson<{ data: TypeSummary[] }>("/api/objects/meta/types");
  const bundles = await Promise.all(types.map((t) => getJson<Bundle>(`/api/objects/meta/types/${encodeURIComponent(t.api_name)}`)));
  return [
    "These are the object types in the ontology. Use the api names below exactly (they are case-sensitive).",
    "`Links` lists how types connect: `→` is a link this type points to, `←` is a link from another type pointing at it. A link name is the key under which the linked objects appear when an object is fetched with its links.",
    "",
    ...bundles.map(describeType).flatMap((block) => [block, ""]),
  ]
    .join("\n")
    .trimEnd();
}
