import { actorOf, writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import type { ActionContext, ActionHandler } from "../types.ts";
import { lockPendingProposal, recordDecision, toProposalInstance, type ProposalDecisionParams, type ProposalInstance } from "./proposal.ts";

/** Proposal.reject: marks a pending proposal rejected. The underlying action is never invoked. */
export const proposalReject: ActionHandler<ProposalInstance, ProposalDecisionParams, ProposalInstance> = async (
  proposal: ProposalInstance,
  params: ProposalDecisionParams,
  ctx: ActionContext,
) =>
  inTransaction(ctx.db, async (trx) => {
    const row = await lockPendingProposal(trx, ctx, proposal.id, "rejected");
    const decided = await recordDecision(trx, ctx, row.id, "rejected", actorOf(ctx), params);
    await writeAudit(trx, ctx, {
      targetId: row.id,
      params: { decisionNote: params.decisionNote ?? null },
      result: { status: "rejected", type: row.type, targetId: row.target_id },
    });
    return toProposalInstance(decided);
  });
