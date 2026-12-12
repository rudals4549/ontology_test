import type { InstanceData } from "../api.ts";

/** A Proposal instance (apps/ontology: sql/03-manufacturing-proposal.sql), as the queue shows it. */
export interface ProposalRow {
  id: string;
  /** the exact handler key, e.g. batch.cancel */
  type: string;
  targetId: string;
  proposedBy: string;
  proposedAt: string;
  rationale: string;
  params: unknown;
  status: string;
  /** Set when the proposal was escalated (or decided): who acted, and their note. */
  reviewedBy: string | null;
  decisionNote: string | null;
}

export function toProposalRow(d: InstanceData): ProposalRow {
  return {
    id: String(d.id),
    type: String(d.type),
    targetId: String(d.targetId),
    proposedBy: String(d.proposedBy),
    proposedAt: String(d.proposedAt),
    rationale: String(d.rationale ?? ""),
    params: d.params,
    status: String(d.status),
    reviewedBy: d.reviewedBy == null ? null : String(d.reviewedBy),
    decisionNote: d.decisionNote == null ? null : String(d.decisionNote),
  };
}

/** Oldest first (the order a reviewer works through a queue); ids like PR-10 sort after PR-9. */
export function sortQueue(rows: ProposalRow[]): ProposalRow[] {
  return [...rows].sort(
    (a, b) => Date.parse(a.proposedAt) - Date.parse(b.proposedAt) || a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
}

/** "batch.cancel" -> "batch": the object type the target id belongs to. */
export function targetTypeOf(handlerKey: string): string {
  const dot = handlerKey.indexOf(".");
  return dot < 0 ? handlerKey : handlerKey.slice(0, dot);
}

/** "newPlannedStart" -> "New planned start" */
export function humanizeKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const dateTimeUtc = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/** An ISO date-time as "May 14, 2026, 8:00 AM UTC"; anything else is returned unchanged. */
export function formatDateTime(value: string): string {
  const t = Date.parse(value);
  return Number.isNaN(t) ? value : `${dateTimeUtc.format(t)} UTC`;
}

export interface ParamEntry {
  label: string;
  value: string;
}

/**
 * The action's parameters as readable label/value pairs: keys humanized, ISO date-times formatted, nested values as JSON.
 * Anything that is not an object (the server does not stop a proposal from carrying one) comes back as a single JSON entry.
 */
export function formatParams(params: unknown): ParamEntry[] {
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    return [{ label: "Value", value: JSON.stringify(params) }];
  }
  return Object.entries(params as Record<string, unknown>).map(([key, v]) => ({
    label: humanizeKey(key),
    value: typeof v === "string" ? (ISO_DATETIME.test(v) ? formatDateTime(v) : v) : JSON.stringify(v),
  }));
}
