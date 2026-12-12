// Shared by proposal.approve and proposal.reject. Nothing here is tied to one schema: every query goes through ctx.schema.
import { Validator } from "@cfworker/json-schema";
import type { Kysely, Selectable } from "kysely";
import type { Database, ProposalTable } from "../../db.ts";
import { eq, instanceQuery, loadType, primaryKey, type Instance } from "../../ontology.ts";
import { actionHandlers } from "../registry.ts";
import { ActionError, type ActionContext, type ActionHandler } from "../types.ts";

export type ProposalRow = Selectable<ProposalTable>;

/** Proposal as exposed by the object routes (property api_names). */
export interface ProposalInstance {
  id: string;
  type: string;
  targetId: string;
  params: unknown;
  rationale: string;
  status: "pending" | "approved" | "rejected" | "escalated";
  proposedBy: string;
  proposedAt: Date;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  decisionNote: string | null;
}

export interface ProposalDecisionParams {
  decisionNote?: string;
}

export function toProposalInstance(row: ProposalRow): ProposalInstance {
  return {
    id: row.id,
    type: row.type,
    targetId: row.target_id,
    params: row.params,
    rationale: row.rationale,
    status: row.status,
    proposedBy: row.proposed_by,
    proposedAt: row.proposed_at,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    decisionNote: row.decision_note,
  };
}

type ProposalStatus = ProposalRow["status"];

/** A proposal that has not been decided yet. An escalated proposal is still open: a human can approve or reject it later. */
export const OPEN_STATUSES: ProposalStatus[] = ["pending", "escalated"];

/**
 * Locks the proposal row and re-reads it, so two concurrent decisions cannot both see the same status. The proposal must be in
 * one of `allowed` (approve and reject: pending or escalated; escalate: pending only).
 */
export async function lockProposal(
  trx: Kysely<Database>,
  ctx: ActionContext,
  id: string,
  verb: string,
  allowed: ProposalStatus[],
): Promise<ProposalRow> {
  const row = await trx.withSchema(ctx.schema).selectFrom("proposal").selectAll().where("id", "=", id).forUpdate().executeTakeFirst();
  if (!row) throw new ActionError(404, `Proposal ${id} no longer exists`);
  if (!allowed.includes(row.status)) {
    const expected = allowed.map((s) => `'${s}'`).join(" or ");
    throw new ActionError(409, `Proposal ${id} cannot be ${verb}: status is '${row.status}', expected ${expected}`);
  }
  return row;
}

/**
 * Writes a decision onto the proposal (the new status and the decision note). The reviewer is the caller, the time comes from the
 * pinned server clock. A later decision on an escalated proposal overwrites the escalation's reviewer, time and note on the row;
 * the escalation itself stays in the audit log.
 */
export async function recordDecision(
  trx: Kysely<Database>,
  ctx: ActionContext,
  id: string,
  from: ProposalStatus[],
  status: "approved" | "rejected" | "escalated",
  reviewedBy: string,
  note: string | undefined,
): Promise<ProposalRow> {
  return trx
    .withSchema(ctx.schema)
    .updateTable("proposal")
    .set({ status, reviewed_by: reviewedBy, reviewed_at: new Date(), decision_note: note ?? null })
    .where("id", "=", id)
    .where("status", "in", from)
    .returningAll()
    .executeTakeFirstOrThrow();
}

// `type` is "<objectTypeApiName>.<actionApiName>", the exact registry key. Case-sensitive: `Batch.cancel` is not `batch.cancel`.
const TYPE_KEY = /^([a-z][A-Za-z0-9]*)\.([a-z][A-Za-z0-9]*)$/;

/**
 * Runs the action a proposal stands for, on the proposal's target, with its stored params. `ctx.db` must be the caller's
 * transaction: the action then joins it, and a failure rolls the whole approval back.
 * The action's context carries the same actor and callerIdentity, so the approver is its audit actor, plus authorizedByProposal.
 */
export async function runProposedAction(
  ctx: ActionContext,
  proposal: Pick<ProposalRow, "id" | "type" | "target_id" | "params">,
): Promise<unknown> {
  const match = TYPE_KEY.exec(proposal.type);
  const objectTypeName = match?.[1];
  const actionName = match?.[2];
  if (!objectTypeName || !actionName) {
    throw new ActionError(422, `Proposal ${proposal.id} has an invalid type '${proposal.type}': expected '<objectType>.<action>', e.g. batch.cancel`);
  }
  if (objectTypeName === "proposal") {
    throw new ActionError(422, `Proposal ${proposal.id} cannot authorize '${proposal.type}': a proposal may not decide proposals`);
  }
  if (!Object.hasOwn(actionHandlers, proposal.type)) {
    throw new ActionError(422, `Proposal ${proposal.id} has type '${proposal.type}', which has no registered handler`);
  }
  const handler = actionHandlers[proposal.type] as ActionHandler<Instance, unknown, unknown>;

  const meta = await loadType(ctx.schema, objectTypeName);
  const actionType = await ctx.db
    .withSchema(ctx.schema)
    .selectFrom("action_type")
    .selectAll()
    .where("object_type_id", "=", meta.type.id)
    .where("api_name", "=", actionName)
    .executeTakeFirst();
  if (!actionType) throw new ActionError(422, `Proposal ${proposal.id} has type '${proposal.type}', which has no action_type metadata`);

  // The stored params were written before anyone reviewed them; check them against the action's own schema first.
  const verdict = new Validator(actionType.parameter_schema as ConstructorParameters<typeof Validator>[0], "2020-12").validate(proposal.params);
  if (!verdict.valid) {
    const why = verdict.errors.map((e) => `${e.instanceLocation}: ${e.error}`).join("; ");
    throw new ActionError(422, `Proposal ${proposal.id} has params that do not fit ${proposal.type}: ${why}`);
  }

  const target = (await instanceQuery(meta, ctx.db)
    .where(eq(primaryKey(meta).datasource_column, proposal.target_id))
    .executeTakeFirst()) as Instance | undefined;
  if (!target) throw new ActionError(404, `Proposal ${proposal.id} targets ${objectTypeName} ${proposal.target_id}, which does not exist`);

  return handler(target, proposal.params, {
    ...ctx,
    objectType: meta.type,
    actionType,
    authorizedByProposal: proposal.id,
  });
}
