import { actorOf, writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import type { ActionContext, ActionHandler } from "../types.ts";
import {
  lockPendingProposal,
  recordDecision,
  runProposedAction,
  toProposalInstance,
  type ProposalDecisionParams,
  type ProposalInstance,
} from "./proposal.ts";

export interface ProposalApproveResult {
  proposal: ProposalInstance;
  /** Whatever the approved action returned. */
  result: unknown;
}

/**
 * Proposal.approve: runs the proposed action and marks the proposal approved, all in ONE transaction. If the action fails, the
 * transaction rolls back: the proposal stays pending and no audit row (neither the action's nor the approval's) is kept.
 */
export const proposalApprove: ActionHandler<ProposalInstance, ProposalDecisionParams, ProposalApproveResult> = async (
  proposal: ProposalInstance,
  params: ProposalDecisionParams,
  ctx: ActionContext,
) =>
  inTransaction(ctx.db, async (trx) => {
    const row = await lockPendingProposal(trx, ctx, proposal.id, "approved");

    // The inner action runs on this transaction, with the approver as its actor and authorizedByProposal in its audit entry.
    const result = await runProposedAction({ ...ctx, db: trx }, row);

    const decided = await recordDecision(trx, ctx, row.id, "approved", actorOf(ctx), params);
    await writeAudit(trx, ctx, {
      targetId: row.id,
      params: { decisionNote: params.decisionNote ?? null },
      result: { status: "approved", type: row.type, targetId: row.target_id },
    });

    return { proposal: toProposalInstance(decided), result };
  });
