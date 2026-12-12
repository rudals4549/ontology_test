import { actorOf, writeAudit } from "../audit.ts";
import { inTransaction } from "../transaction.ts";
import type { ActionContext, ActionHandler } from "../types.ts";
import { OPEN_STATUSES, lockProposal, recordDecision, toProposalInstance, type ProposalDecisionParams, type ProposalInstance } from "./proposal.ts";

/** Proposal.reject: marks a pending or escalated proposal rejected. The underlying action is never invoked. */
export const proposalReject: ActionHandler<ProposalInstance, ProposalDecisionParams, ProposalInstance> = async (
  proposal: ProposalInstance,
  params: ProposalDecisionParams,
  ctx: ActionContext,
) =>
  inTransaction(ctx.db, async (trx) => {
    const row = await lockProposal(trx, ctx, proposal.id, "rejected", OPEN_STATUSES);
    const decided = await recordDecision(trx, ctx, row.id, OPEN_STATUSES, "rejected", actorOf(ctx), params.decisionNote);
    await writeAudit(trx, ctx, {
      targetId: row.id,
      params: { decisionNote: params.decisionNote ?? null },
      result: { status: "rejected", previousStatus: row.status, type: row.type, targetId: row.target_id },
    });
    return toProposalInstance(decided);
  });
