-- insurance-claim-actions.sql
-- Adds the DataIssue object type and the Claim actions: autoApprove, requestMoreInfo, flagDataIssue.
-- Additive and idempotent (no DROP): safe to apply on top of insurance-base.sql. Re-apply it after that seed is re-run.
--   pnpm run-sql sql/insurance-claim-actions.sql
-- Handlers: apps/ontology/src/actions/insurance/claim{AutoApprove,RequestMoreInfo,FlagDataIssue}.ts (claim.autoApprove, ...).
-- Keep each parameter_schema in sync with its handler's params type.

-- Ids are text domain ids (DI-1, DI-2, ...) drawn from a sequence, per the project convention.
CREATE SEQUENCE IF NOT EXISTS insurance.data_issue_id_seq;

CREATE TABLE IF NOT EXISTS insurance.data_issue (
  id       TEXT PRIMARY KEY DEFAULT ('DI-' || nextval('insurance.data_issue_id_seq')::text),
  claim_id TEXT NOT NULL REFERENCES insurance.claim(id),
  reason   TEXT NOT NULL,
  status   TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved'))
);

ALTER SEQUENCE insurance.data_issue_id_seq OWNED BY insurance.data_issue.id;

INSERT INTO insurance.object_type (id, api_name, name, description, schema, datasource_table) VALUES
  ('05489a5e-da45-40e0-a0b8-d3b7a2b311e8', 'dataIssue', 'Data Issue', 'A data-quality problem found on a claim, open until it is resolved', 'insurance', 'data_issue')
ON CONFLICT (api_name) DO NOTHING;

INSERT INTO insurance.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column) VALUES
  ('7bced329-1ab7-445a-9cc3-b0f537f34a1f',      '05489a5e-da45-40e0-a0b8-d3b7a2b311e8', 'id',      'ID',      'string', true, false, true,  'id'),
  ('7e936486-efdd-409c-8129-8a0b5af08489', '05489a5e-da45-40e0-a0b8-d3b7a2b311e8', 'claimId', 'Claim',   'string', true, false, false, 'claim_id'),
  ('a996ba25-f483-4717-8556-c0b6be6a670e',  '05489a5e-da45-40e0-a0b8-d3b7a2b311e8', 'reason',  'Reason',  'string', true, true,  false, 'reason'),
  ('737d1990-954e-49e6-97cd-ef6d50cc1000',  '05489a5e-da45-40e0-a0b8-d3b7a2b311e8', 'status',  'Status',  'enum',   true, false, false, 'status')
ON CONFLICT (object_type_id, api_name) DO NOTHING;

-- DataIssue.claimId -> Claim, many issues per claim (same shape as Claim.policyId -> Policy).
INSERT INTO insurance.link (id, api_name, name, inverse_api_name, inverse_name, source_type_id, target_type_id, via_property_id, cardinality) VALUES
  ('2ce18064-7666-4783-82e9-e4fe7913a6f3', 'claim', 'Claim', 'dataIssues', 'Data Issues', '05489a5e-da45-40e0-a0b8-d3b7a2b311e8', '512de3ee-92cc-4e26-83b8-b3e136550aed', '7e936486-efdd-409c-8129-8a0b5af08489', 'many_to_one')
ON CONFLICT (id) DO NOTHING;

INSERT INTO insurance.action_type (id, object_type_id, api_name, name, description, parameter_schema) VALUES
  ('ca7b88d5-cd1f-480c-94af-64dde4049b0f', '512de3ee-92cc-4e26-83b8-b3e136550aed', 'autoApprove', 'Auto-Approve',
   'Approve a filed claim without manual review. Requires: an active policy covering the incident date, filing within the policy''s reporting window, complete documents, an amount that is positive and no more than the amount claimed, and a cited coverage clause of this policy with a limit at least the approved amount. Sets the claim to autoApproved',
   '{"type":"object","properties":{"reason":{"type":"string","minLength":1},"citedClauseIds":{"type":"array","items":{"type":"string","minLength":1},"minItems":1,"uniqueItems":true},"approvedAmount":{"type":"number","exclusiveMinimum":0}},"required":["reason","citedClauseIds","approvedAmount"]}'),
  ('9d1cb21f-3ee7-497b-8136-958be7cff46b', '512de3ee-92cc-4e26-83b8-b3e136550aed', 'requestMoreInfo', 'Request More Info',
   'Ask for more information on a filed claim and move it to pendingReview',
   '{"type":"object","properties":{"reason":{"type":"string","minLength":1},"requestedInfo":{"type":"string","minLength":1}},"required":["reason","requestedInfo"]}'),
  ('e14ca078-a832-4380-a357-33f96b07d542', '512de3ee-92cc-4e26-83b8-b3e136550aed', 'flagDataIssue', 'Flag Data Issue',
   'Raise a data-quality problem on a claim by creating an open DataIssue. The claim is not approved, denied or otherwise changed',
   '{"type":"object","properties":{"reason":{"type":"string","minLength":1}},"required":["reason"]}')
ON CONFLICT (object_type_id, api_name) DO NOTHING;
