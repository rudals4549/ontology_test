import type { Selectable } from "kysely";
import type { InsuranceDataIssue } from "../../db.ts";
import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toClaimInstance, type ClaimInstance } from "./claim.ts";

/** DataIssue as exposed by the object routes (property api_names). */
export interface DataIssueInstance {
  id: string;
  claimId: string;
  reason: string;
  status: "open" | "resolved";
}

export interface ClaimFlagDataIssueParams {
  reason: string;
}

export interface ClaimFlagDataIssueResult {
  claim: ClaimInstance;
  dataIssue: DataIssueInstance;
}

function toDataIssueInstance(row: Selectable<InsuranceDataIssue>): DataIssueInstance {
  return { id: row.id, claimId: row.claim_id, reason: row.reason, status: row.status };
}

/**
 * Claim.flagDataIssue: records a data-quality problem by creating an open DataIssue linked to the claim. It only records the
 * concern: the claim is not approved, denied or otherwise changed, so a claim in any status can be flagged.
 */
export const claimFlagDataIssue: ActionHandler<ClaimInstance, ClaimFlagDataIssueParams, ClaimFlagDataIssueResult> = async (
  claim: ClaimInstance,
  params: ClaimFlagDataIssueParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "insurance") {
    throw new ActionError(400, `claim.flagDataIssue only runs against the insurance schema, got ${ctx.schema}`);
  }

  return inTransaction(ctx.db, async (trx) => {
    // Share-lock the claim so it cannot be deleted while the issue is being written (data_issue.claim_id references it).
    const current = await trx.selectFrom("insurance.claim").selectAll().where("id", "=", claim.id).forShare().executeTakeFirst();
    if (!current) throw new ActionError(404, `Claim ${claim.id} no longer exists`);

    // id and status come from the table defaults (DI-<n>, 'open').
    const issue = await trx
      .insertInto("insurance.data_issue")
      .values({ claim_id: claim.id, reason: params.reason })
      .returningAll()
      .executeTakeFirstOrThrow();

    await writeAudit(trx, ctx, {
      targetId: claim.id,
      params: { reason: params.reason },
      result: { dataIssueId: issue.id, status: issue.status, claimStatus: current.status },
    });

    return { claim: toClaimInstance(current), dataIssue: toDataIssueInstance(issue) };
  });
};
