import { Kysely, PostgresDialect, type Generated } from "kysely";
import pg from "pg";
import type { InstanceSchema } from "./schemas.ts";

// numeric columns (capacity, temperatures, sugar levels...) come back from pg as strings by default.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v: string) => parseFloat(v));
// DATE columns (incident dates, policy periods...) stay as their "YYYY-MM-DD" text. By default pg builds a Date at the server's LOCAL
// midnight, which JSON turns into the previous day's evening in UTC (2026-01-01 became 2025-12-31T15:00:00.000Z on a UTC+9 server).
pg.types.setTypeParser(pg.types.builtins.DATE, (v: string) => v);

type Json = unknown;

// ---------------------------------------------------------------------------
// Metadata + audit tables: identical shape in every instance schema, so they are
// declared WITHOUT a schema prefix. Pick the schema at query time:
//   db.withSchema(schema).selectFrom("object_type")
// ---------------------------------------------------------------------------

export interface ObjectTypeTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  description: string | null;
  status: Generated<string>;
  visibility: Generated<string>;
  point_of_contact: string | null;
  edits_enabled: Generated<boolean>;
  schema: string;
  datasource_table: string;
}

export interface PropertyTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  object_type_id: string;
  // Free-text column in SQL (no CHECK); these are the values the seed uses.
  data_type: "string" | "number" | "enum" | "datetime" | "json" | "string[]";
  required: Generated<boolean>;
  is_title: Generated<boolean>;
  is_primary_key: Generated<boolean>;
  datasource_column: string;
}

export interface LinkTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  inverse_api_name: string;
  inverse_name: string;
  source_type_id: string;
  target_type_id: string;
  via_property_id: string;
  cardinality: "one_to_one" | "one_to_many" | "many_to_one" | "many_to_many";
}

export interface ActionTypeTable {
  id: Generated<string>;
  api_name: string;
  name: string;
  object_type_id: string;
  description: string | null;
  parameter_schema: Json;
  /** Callers (x-caller-identity values) allowed to run the action. NULL or empty: unrestricted. */
  allowed_callers: string[] | null;
}

/** One row per access decision on an action call (allowed or denied). Schema-agnostic, like audit_log. */
export interface AccessLogTable {
  id: Generated<string>;
  caller_identity: string;
  /** api_name of the action, e.g. "approve" */
  action_type: string;
  /** api_name of the object type the action was called on, e.g. "proposal" */
  target_type: string;
  target_id: string;
  decision: "allowed" | "denied";
  reason: string;
  timestamp: Generated<Date>;
}

export interface AuditLogTable {
  id: Generated<string>;
  action_type_id: string;
  action_api_name: string;
  target_type_id: string;
  target_type_api_name: string;
  target_id: string;
  actor: string;
  params: Json | null;
  result: Json | null;
  created_at: Generated<Date>;
}

// ---------------------------------------------------------------------------
// Instance tables: keyed "<schema>.<table>" (Kysely splits the dot into schema + table).
// ---------------------------------------------------------------------------

export interface ManufacturingTank {
  id: string;
  name: string;
  capacity: number;
  status: string;
  current_temperature: number | null;
  commissioned_at: Date;
}

export interface ManufacturingLine {
  id: string;
  name: string;
  status: string;
  commissioned_at: Date;
}

export interface ManufacturingBatch {
  id: string;
  recipe_id: string | null;
  target_volume: number | null;
  status: string;
  planned_start: Date | null;
  planned_transfer_at: Date | null;
  current_sugar_level: number | null;
  current_temperature: number | null;
  days_fermenting: number | null;
  assigned_tank_id: string | null;
  assigned_operator_id: string | null;
  last_operator_note: string | null;
}

export interface ManufacturingBottlingRun {
  id: string;
  batch_id: string | null;
  line_id: string | null;
  planned_start: Date | null;
  status: string;
  assigned_operator_id: string | null;
}

export interface ManufacturingMaintenanceLog {
  id: string;
  target_type: string;
  target_id: string;
  type: string;
  status: string;
  planned_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  notes: string | null;
}

export interface ManufacturingOperator {
  id: string;
  name: string;
  certifications: string[] | null;
  shift: string;
}

export interface ManufacturingRecipe {
  id: string;
  name: string;
  target_sugar_curve: Json;
  fermentation_days: number;
  required_ingredients: string[] | null;
  notes: string | null;
}

export interface ManufacturingQualityTest {
  id: string;
  batch_id: string | null;
  test_date: Date;
  ph: number | null;
  sugar_level: number | null;
  notes: string | null;
  tested_by: string | null;
}

/** Proposal rows (see sql/03-manufacturing-proposal.sql). Same shape in every instance schema that has proposals. */
export interface ProposalTable {
  id: Generated<string>;
  type: string;
  target_id: string;
  params: Json;
  rationale: string;
  status: Generated<"pending" | "approved" | "rejected" | "escalated">;
  proposed_by: string;
  proposed_at: Generated<Date>;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  decision_note: string | null;
}

/** Flag logs (see sql/04-manufacturing-flag-log.sql): a concern raised on a batch. */
export interface ManufacturingFlagLog {
  id: Generated<string>;
  batch_id: string;
  reason: string;
  severity: "low" | "medium" | "high";
  status: Generated<"open" | "resolved" | "dismissed">;
  flagged_by: string;
  flagged_at: Date;
  resolved_at: Date | null;
}

/** Insurance instance tables (see sql/insurance-base.sql). DATE columns arrive as "YYYY-MM-DD" strings, NUMERIC as number. */
export interface InsurancePolicy {
  id: string;
  policy_number: string;
  customer_id: string | null;
  template_id: string | null;
  start_date: string | null;
  end_date: string | null;
  premium: number | null;
  status: string;
  driver_scope: string | null;
  reporting_window_days: number | null;
}

export interface InsuranceCoverageClause {
  id: string;
  policy_template_id: string | null;
  policy_id: string | null;
  effect: string;
  category: string | null;
  text: string | null;
  overrides_clause_id: string | null;
  limit_amount: number | null;
  deductible_amount: number | null;
}

export interface InsuranceClaim {
  id: string;
  claim_number: string;
  policy_id: string | null;
  customer_id: string | null;
  incident_date: string | null;
  filed_date: string | null;
  claim_type: string | null;
  amount_claimed: number | null;
  status: string;
  narrative: string | null;
  documents_complete: boolean | null;
}

/** Data issues (see sql/insurance-claim-actions.sql): a data-quality problem found on a claim. */
export interface InsuranceDataIssue {
  id: Generated<string>;
  claim_id: string;
  reason: string;
  status: Generated<"open" | "resolved">;
}

export interface Database {
  // schema-agnostic
  object_type: ObjectTypeTable;
  property: PropertyTable;
  link: LinkTable;
  action_type: ActionTypeTable;
  audit_log: AuditLogTable;
  access_log: AccessLogTable;
  proposal: ProposalTable;

  // schema-prefixed instance tables
  "manufacturing.tank": ManufacturingTank;
  "manufacturing.line": ManufacturingLine;
  "manufacturing.batch": ManufacturingBatch;
  "manufacturing.bottling_run": ManufacturingBottlingRun;
  "manufacturing.maintenance_log": ManufacturingMaintenanceLog;
  "manufacturing.operator": ManufacturingOperator;
  "manufacturing.recipe": ManufacturingRecipe;
  "manufacturing.quality_test": ManufacturingQualityTest;
  "manufacturing.flag_log": ManufacturingFlagLog;

  "insurance.policy": InsurancePolicy;
  "insurance.coverage_clause": InsuranceCoverageClause;
  "insurance.claim": InsuranceClaim;
  "insurance.data_issue": InsuranceDataIssue;
}

// Compile-time guard: every key above that is schema-prefixed must use a known instance schema.
type _PrefixedKeys = Extract<keyof Database, `${string}.${string}`>;
type _Schemas = _PrefixedKeys extends `${infer S}.${string}` ? S : never;
const _schemaCheck: _Schemas extends InstanceSchema ? true : false = true;
void _schemaCheck;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set (expected in the workspace root .env).");
}

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString }),
  }),
});
