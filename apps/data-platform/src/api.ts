// Types mirror the ontology server's meta routes (apps/ontology/src/routes/meta.ts).

export interface ObjectType {
  id: string;
  api_name: string;
  name: string;
  description: string | null;
  status: string;
  visibility: string;
  point_of_contact: string | null;
  edits_enabled: boolean;
  schema: string;
  datasource_table: string;
  /** null when the server could not count the instance table */
  instance_count: number | null;
}

export interface Property {
  id: string;
  api_name: string;
  name: string;
  data_type: string;
  required: boolean;
  is_title: boolean;
  is_primary_key: boolean;
  datasource_column: string;
}

export interface Link {
  id: string;
  api_name: string;
  name: string;
  inverse_api_name: string;
  inverse_name: string;
  cardinality: string;
  via_property_api_name: string;
}

export interface OutboundLink extends Link {
  target_type_api_name: string;
}

export interface InboundLink extends Link {
  source_type_api_name: string;
}

export interface ActionType {
  id: string;
  api_name: string;
  name: string;
  description: string | null;
  parameter_schema: unknown;
}

export interface TypeBundle {
  objectType: ObjectType;
  properties: Property[];
  links: { outbound: OutboundLink[]; inbound: InboundLink[] };
  actions: ActionType[];
}

export class ApiError extends Error {
  status: number;
  /** field-level problems the server reported (e.g. parameter schema violations) */
  details: { path: string; message: string }[];
  constructor(status: number, message: string, details: { path: string; message: string }[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json().catch(() => null)) as {
    error?: string;
    details?: { path: string; message: string }[];
  } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`, body?.details);
  return body as T;
}

export async function listTypes(): Promise<ObjectType[]> {
  return (await request<{ data: ObjectType[] }>("/api/objects/meta/types")).data;
}

// Bundle cache for the Object Explorer, which needs type metadata for many types while browsing.
const bundleCache = new Map<string, Promise<TypeBundle>>();

/** Cached getTypeBundle; a failed request is not cached. */
export function loadBundle(apiName: string): Promise<TypeBundle> {
  let cached = bundleCache.get(apiName);
  if (!cached) {
    cached = getTypeBundle(apiName);
    bundleCache.set(apiName, cached);
    cached.catch(() => bundleCache.delete(apiName));
  }
  return cached;
}

export function getTypeBundle(apiName: string): Promise<TypeBundle> {
  return request(`/api/objects/meta/types/${encodeURIComponent(apiName)}`);
}

export async function patchType(
  apiName: string,
  patch: { name?: string; description?: string | null },
): Promise<ObjectType> {
  bundleCache.delete(apiName); // metadata is changing; drop the stale copy
  const res = await request<{ objectType: ObjectType }>(`/api/objects/meta/types/${encodeURIComponent(apiName)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  return res.objectType;
}

// ---- instances (apps/ontology/src/routes/objects.ts) ----

/** One instance: property api_name -> value (dates arrive as ISO strings). */
export type InstanceData = Record<string, unknown>;

export interface InstanceList {
  objectType: string;
  limit: number;
  offset: number;
  count: number;
  data: InstanceData[];
}

export interface ResolvedLink {
  name: string;
  targetType: string;
  cardinality: string;
  data: InstanceData | InstanceData[] | null;
}

export interface InstanceDetail {
  objectType: string;
  properties: InstanceData;
  links: { outbound: Record<string, ResolvedLink>; inbound: Record<string, ResolvedLink> };
}

export function listInstances(type: string, limit: number, offset: number, q?: string): Promise<InstanceList> {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (q) params.set("q", q);
  return request(`/api/objects/${encodeURIComponent(type)}?${params}`);
}

export interface SearchGroup {
  objectType: string;
  objectTypeName: string;
  /** all matches in this type; `data` holds only the first few */
  total: number;
  data: InstanceData[];
}

/** Searches every object type; only types with at least one match come back. */
export async function searchAllTypes(q: string, limitPerType = 10): Promise<SearchGroup[]> {
  const params = new URLSearchParams({ q, limit: String(limitPerType) });
  return (await request<{ results: SearchGroup[] }>(`/api/objects/search?${params}`)).results;
}

export function getInstance(type: string, id: string): Promise<InstanceDetail> {
  return request(`/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}`);
}

// ---- actions ----

export interface ActionResult {
  objectType: string;
  id: string;
  action: string;
  result: unknown;
}

/**
 * POST /api/objects/:type/:id/actions/:actionName — body is the action's parameters object.
 * `headers` are extra request headers, e.g. `x-caller-identity` (who is calling; the server records it as the audit actor).
 */
export function runAction(
  type: string,
  id: string,
  actionApiName: string,
  params: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<ActionResult> {
  return request(
    `/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}/actions/${encodeURIComponent(actionApiName)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(params),
    },
  );
}

/** Every instance of a type: pages through the list route (200 per request) until the last page. */
export async function listAllInstances(type: string): Promise<InstanceData[]> {
  const pageSize = 200; // the server's maximum
  const all: InstanceData[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await listInstances(type, pageSize, offset);
    all.push(...page.data);
    if (page.count < pageSize) return all;
  }
}

/** Instances whose properties equal the given values (the list route's `?<property>=<value>` filters). */
export async function listFiltered(type: string, filters: Record<string, string>, limit = 200): Promise<InstanceData[]> {
  const params = new URLSearchParams({ ...filters, limit: String(limit) });
  return (await request<InstanceList>(`/api/objects/${encodeURIComponent(type)}?${params}`)).data;
}

// ---- audit log ----

export interface AuditEntry {
  id: string;
  /** api_name of the action when it ran (snapshot) */
  action: string;
  /** current display name of the action; null if the action type no longer exists */
  actionName: string | null;
  actor: string;
  params: unknown;
  result: unknown;
  createdAt: string;
}

/** GET /api/objects/:type/:id/audit — newest first. */
export async function getAudit(type: string, id: string): Promise<AuditEntry[]> {
  return (await request<{ data: AuditEntry[] }>(`/api/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}/audit`)).data;
}
