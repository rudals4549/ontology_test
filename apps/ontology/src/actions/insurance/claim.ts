import type { Selectable } from "kysely";
import type { InsuranceClaim } from "../../db.ts";

/** Claim as exposed by the object routes (property api_names). */
export interface ClaimInstance {
  id: string;
  claimNumber: string;
  policyId: string | null;
  customerId: string | null;
  /** "YYYY-MM-DD" */
  incidentDate: string | null;
  /** "YYYY-MM-DD" */
  filedDate: string | null;
  claimType: string | null;
  amountClaimed: number | null;
  status: string;
  narrative: string | null;
  documentsComplete: boolean | null;
}

export function toClaimInstance(row: Selectable<InsuranceClaim>): ClaimInstance {
  return {
    id: row.id,
    claimNumber: row.claim_number,
    policyId: row.policy_id,
    customerId: row.customer_id,
    incidentDate: row.incident_date,
    filedDate: row.filed_date,
    claimType: row.claim_type,
    amountClaimed: row.amount_claimed,
    status: row.status,
    narrative: row.narrative,
    documentsComplete: row.documents_complete,
  };
}

/**
 * A DATE column ("YYYY-MM-DD", see the DATE parser in db.ts) as a whole-day number (days since 1970-01-01), so dates compare and
 * subtract in whole days with no time zone in the way. Returns NaN for anything that is not a plain calendar date (e.g. "infinity").
 */
export function dayNumber(day: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return NaN;
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}
