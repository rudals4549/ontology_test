import { actorOf, writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import type { ActionContext, ActionHandler } from "../types.ts";
import { lockProposal, recordDecision, toProposalInstance, type ProposalInstance } from "./proposal.ts";

export interface ProposalEscalateParams {
  /** Why the proposal needs a human: what could not be supported. Stored as the proposal's decision note. */
  note: string;
}

/**
 * Proposal.escalate: hands a pending proposal to a human reviewer. The proposed action is NOT invoked and the proposal stays open:
 * Proposal.approve and Proposal.reject still work on it. Only a pending proposal can be escalated (not one already escalated).
 */
export const proposalEscalate: ActionHandler<ProposalInstance, ProposalEscalateParams, ProposalInstance> = async (
  proposal: ProposalInstance,
  params: ProposalEscalateParams,
  ctx: ActionContext,
) =>
  inTransaction(ctx.db, async (trx) => {
    const row = await lockProposal(trx, ctx, proposal.id, "escalated", ["pending"]);
    const decided = await recordDecision(trx, ctx, row.id, ["pending"], "escalated", actorOf(ctx), params.note);
    await writeAudit(trx, ctx, {
      targetId: row.id,
      params: { note: params.note },
      result: { status: "escalated", previousStatus: row.status, type: row.type, targetId: row.target_id },
    });
    return toProposalInstance(decided);
  });
