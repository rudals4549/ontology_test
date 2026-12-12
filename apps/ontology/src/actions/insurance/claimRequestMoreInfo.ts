import { writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";
import { toClaimInstance, type ClaimInstance } from "./claim.ts";

export interface ClaimRequestMoreInfoParams {
  /** Why more information is needed; recorded in the audit entry. */
  reason: string;
  /** What is being asked for; recorded in the audit entry (the claim has no column for it). */
  requestedInfo: string;
}

/** Claim.requestMoreInfo: moves a filed claim to `pendingReview` and records what was asked for. Only a `filed` claim qualifies. */
export const claimRequestMoreInfo: ActionHandler<ClaimInstance, ClaimRequestMoreInfoParams, ClaimInstance> = async (
  claim: ClaimInstance,
  params: ClaimRequestMoreInfoParams,
  ctx: ActionContext,
) => {
  if (ctx.schema !== "insurance") {
    throw new ActionError(400, `claim.requestMoreInfo only runs against the insurance schema, got ${ctx.schema}`);
  }

  if (claim.status !== "filed") {
    throw new ActionError(409, `Claim ${claim.id} cannot be sent for more information: status is '${claim.status}', expected 'filed'`);
  }

  return inTransaction(ctx.db, async (trx) => {
    // Re-check status in the WHERE so a concurrent status change can't slip past the check above.
    const updated = await trx
      .updateTable("insurance.claim")
      .set({ status: "pendingReview" })
      .where("id", "=", claim.id)
      .where("status", "=", "filed")
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new ActionError(409, `Claim ${claim.id} changed while requesting more information; it is no longer 'filed'`);
    }

    await writeAudit(trx, ctx, {
      targetId: claim.id,
      params: { reason: params.reason, requestedInfo: params.requestedInfo },
      result: { previousStatus: claim.status, status: "pendingReview" },
    });

    return toClaimInstance(updated);
  });
};
