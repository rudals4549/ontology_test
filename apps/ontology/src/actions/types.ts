import type { Kysely, Selectable } from "kysely";
import type { ActionTypeTable, Database } from "../db.ts";
import type { ObjectTypeRow } from "../ontology.ts";
import type { InstanceSchema } from "../schemas.ts";

export type ActionTypeRow = Selectable<ActionTypeTable>;

/** Everything an action handler may need besides the instance and its params. */
export interface ActionContext {
  db: Kysely<Database>;
  /** Schema whose metadata/audit tables this invocation runs against. */
  schema: InstanceSchema;
  actor: string;
  /** Identity of the calling program (x-caller-identity header, e.g. an agent's name); absent for plain callers. */
  callerIdentity?: string;
  /** Set when the action runs because an approved Proposal authorized it; recorded in the action's audit entry. */
  authorizedByProposal?: string;
  objectType: ObjectTypeRow;
  actionType: ActionTypeRow;
}

/**
 * instance: the object the action was called on (property api_names as keys).
 * params:   already validated against the action's parameter_schema.
 */
export type ActionHandler<TInstance, TParams = undefined, TResult = unknown> = (
  instance: TInstance,
  params: TParams,
  ctx: ActionContext,
) => Promise<TResult>;

/** Thrown by handlers for business-rule violations; the route maps it to an HTTP error. */
export class ActionError extends Error {
  status: 400 | 404 | 409 | 422;
  constructor(status: ActionError["status"], message: string) {
    super(message);
    this.name = "ActionError";
    this.status = status;
  }
}
