import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { dayNumber, toClaimInstance, type ClaimInstance } from "./claim.ts";

export interface ClaimAutoApproveParams {
  /** Why the claim qualifies; recorded in the audit entry. */
  reason: string;
  /** The CoverageClause ids the approval rests on. */
  citedClauseIds: string[];
  /** The amount approved: positive and at most the amount claimed. */
  approvedAmount: number;
}

/**
 * Claim.autoApprove: approves a filed claim without manual review, but only when every rule below holds. All the failing rules are
 * reported together (422), so the caller sees everything that stops the approval, not just the first. The claim's status becomes
 * `autoApproved`; the approved amount and the cited clauses are recorded in the audit entry (the claim has no column for them).
 *
 * It checks the rules about the claim, its policy, the dates, the documents and the amount. It does NOT evaluate whether an
 * exclusion applies to the incident: that is the caller's reasoning, recorded in `reason` and `citedClauseIds`.
 */
export const claimAutoApprove: ActionHandler<ClaimInstance, ClaimAutoApproveParams, ClaimInstance> = async (
  claim: ClaimInstance,
  params: ClaimAutoApproveParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "insurance") {
    throw new ActionError(400, `claim.autoApprove only runs against the insurance schema, got ${ctx.schema}`);
  }

  return inTransaction(ctx.db, async (trx) => {
    // Lock the claim so two approvals (or an approval and another status change) cannot both pass the checks below.
    const current = await trx.selectFrom("insurance.claim").selectAll().where("id", "=", claim.id).forUpdate().executeTakeFirst();
    if (!current) throw new ActionError(404, `Claim ${claim.id} no longer exists`);
    if (current.status !== "filed") {
      throw new ActionError(409, `Claim ${claim.id} cannot be auto-approved: status is '${current.status}', expected 'filed'`);
    }

    const failures: string[] = [];

    const policy = current.policy_id
      ? await trx.selectFrom("insurance.policy").selectAll().where("id", "=", current.policy_id).forShare().executeTakeFirst()
      : undefined;
    if (!policy) {
      failures.push(`linked policy ${current.policy_id ?? "(none)"} does not exist`);
    } else {
      if (policy.status !== "active") failures.push(`policy ${policy.id} is '${policy.status}', expected 'active'`);

      const incident = current.incident_date === null ? NaN : dayNumber(current.incident_date);
      const filed = current.filed_date === null ? NaN : dayNumber(current.filed_date);
      const start = policy.start_date === null ? NaN : dayNumber(policy.start_date);
      const end = policy.end_date === null ? NaN : dayNumber(policy.end_date);

      if (Number.isNaN(incident)) {
        failures.push("claim has no valid incidentDate");
      } else if (Number.isNaN(start) || Number.isNaN(end)) {
        failures.push(`policy ${policy.id} has no valid startDate/endDate, so the incident date cannot be checked against it`);
      } else if (incident < start || incident > end) {
        failures.push(`incidentDate ${current.incident_date} is outside the policy period ${policy.start_date} to ${policy.end_date}`);
      }

      if (Number.isNaN(filed)) {
        failures.push("claim has no valid filedDate");
      } else if (!Number.isNaN(incident)) {
        if (policy.reporting_window_days === null) {
          failures.push(`policy ${policy.id} has no reportingWindowDays`);
        } else if (filed < incident) {
          failures.push(`filedDate ${current.filed_date} is before incidentDate ${current.incident_date}`);
        } else if (filed - incident > policy.reporting_window_days) {
          failures.push(`filed ${filed - incident} days after the incident, beyond the policy's reporting window of ${policy.reporting_window_days} days`);
        }
      }
    }

    if (current.documents_complete !== true) failures.push("documents are not complete");

    if (!(params.approvedAmount > 0)) {
      failures.push("approvedAmount must be positive");
    } else if (current.amount_claimed === null) {
      failures.push("claim has no amountClaimed to approve against");
    } else if (params.approvedAmount > current.amount_claimed) {
      failures.push(`approvedAmount ${params.approvedAmount} is more than amountClaimed ${current.amount_claimed}`);
    }

    // Every cited clause must exist and belong to this claim's policy (its template, or the policy itself): citing a clause of
    // another policy or template, or one that does not exist, supports nothing.
    const clauses = await trx.selectFrom("insurance.coverage_clause").selectAll().where("id", "in", params.citedClauseIds).execute();
    const found = new Map(clauses.map((c) => [c.id, c]));
    const missing = params.citedClauseIds.filter((id) => !found.has(id));
    if (missing.length > 0) failures.push(`cited clause(s) do not exist: ${missing.join(", ")}`);
    if (policy) {
      const foreign = clauses.filter((c) => c.policy_id !== policy.id && !(c.policy_template_id !== null && c.policy_template_id === policy.template_id));
      if (foreign.length > 0) failures.push(`cited clause(s) do not apply to policy ${policy.id}: ${foreign.map((c) => c.id).join(", ")}`);
    }
    const limitClauses = clauses.filter((c) => c.limit_amount !== null && c.limit_amount >= params.approvedAmount);
    if (limitClauses.length === 0) {
      failures.push(`no cited clause has a limitAmount of at least the approvedAmount ${params.approvedAmount}`);
    }

    if (failures.length > 0) {
      throw new ActionError(422, `Claim ${claim.id} cannot be auto-approved: ${failures.join("; ")}`);
    }

    const updated = await trx
      .updateTable("insurance.claim")
      .set({ status: "autoApproved" })
      .where("id", "=", claim.id)
      .where("status", "=", "filed")
      .returningAll()
      .executeTakeFirstOrThrow();

    await writeAudit(trx, ctx, {
      targetId: claim.id,
      params: { reason: params.reason, citedClauseIds: params.citedClauseIds, approvedAmount: params.approvedAmount },
      result: { previousStatus: "filed", status: "autoApproved", policyId: current.policy_id, limitClauseIds: limitClauses.map((c) => c.id) },
    });

    return toClaimInstance(updated);
  });
};
