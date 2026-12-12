-- 03-manufacturing-proposal.sql
-- Adds the Proposal object type: an agent's case for running an action, waiting for a human decision.
-- Additive and idempotent (no DROP): safe to apply on top of any 01/02 seed.
--   pnpm run-sql sql/03-manufacturing-proposal.sql
-- Handlers: apps/ontology/src/actions/shared (proposal.approve, proposal.reject).

-- Ids are text domain ids (PR-1, PR-2, ...) drawn from a sequence, per the project convention.
CREATE SEQUENCE IF NOT EXISTS manufacturing.proposal_id_seq;

CREATE TABLE IF NOT EXISTS manufacturing.proposal (
  id            TEXT PRIMARY KEY DEFAULT ('PR-' || nextval('manufacturing.proposal_id_seq')::text),
  type          TEXT NOT NULL,
  target_id     TEXT NOT NULL,
  params        JSONB NOT NULL,
  rationale     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  proposed_by   TEXT NOT NULL,
  proposed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by   TEXT,
  reviewed_at   TIMESTAMPTZ,
  decision_note TEXT
);

ALTER SEQUENCE manufacturing.proposal_id_seq OWNED BY manufacturing.proposal.id;

INSERT INTO manufacturing.object_type (id, api_name, name, description, schema, datasource_table) VALUES
  ('339635b2-5006-44b5-86ad-6880c4bf7fc2', 'proposal', 'Proposal', 'An agent''s case for running an action, waiting for a human decision', 'manufacturing', 'proposal')
ON CONFLICT (api_name) DO NOTHING;

INSERT INTO manufacturing.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column) VALUES
  ('b0fe7f8c-c04e-4a58-b6ed-be82df8e7a77', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'id', 'ID', 'string', true, false, true, 'id'),
  ('a06c4f8f-02da-4a7f-97f3-a974363eaf99', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'type', 'Type', 'string', true, true, false, 'type'),
  ('30fabfb5-3c63-415e-aacd-a5a7e1826935', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'targetId', 'Target ID', 'string', true, false, false, 'target_id'),
  ('0d7f5f67-cf37-4dfc-ad17-ba6bac1f2de7', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'params', 'Params', 'json', true, false, false, 'params'),
  ('30d88bc8-7124-4350-a05e-1660032f3ba0', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'rationale', 'Rationale', 'string', true, false, false, 'rationale'),
  ('2311e44a-c59d-4a59-a188-e38521e724b4', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'status', 'Status', 'enum', true, false, false, 'status'),
  ('f05870a3-070a-4ceb-a00f-d570bd14e584', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'proposedBy', 'Proposed By', 'string', true, false, false, 'proposed_by'),
  ('8d39d8f8-eb61-4cd8-b829-bff279138a38', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'proposedAt', 'Proposed At', 'datetime', true, false, false, 'proposed_at'),
  ('ee4e0ba4-741c-45f9-b6c3-e9c490557e42', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'reviewedBy', 'Reviewed By', 'string', false, false, false, 'reviewed_by'),
  ('7eb34e3f-20a6-4c08-aeaf-7bb19e961afb', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'reviewedAt', 'Reviewed At', 'datetime', false, false, false, 'reviewed_at'),
  ('8ac8f27e-1088-4145-85b3-b9aca4bd7353', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'decisionNote', 'Decision Note', 'string', false, false, false, 'decision_note')
ON CONFLICT (object_type_id, api_name) DO NOTHING;

INSERT INTO manufacturing.action_type (id, object_type_id, api_name, name, description, parameter_schema) VALUES
  ('7c339b3f-486c-4c8e-81b0-919df220aee1', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'approve', 'Approve', 'Approve a pending proposal and run the action it proposes', '{"type":"object","properties":{"decisionNote":{"type":"string"}}}'),
  ('300441d2-9c52-492d-98a2-51c7205b76e8', '339635b2-5006-44b5-86ad-6880c4bf7fc2', 'reject', 'Reject', 'Reject a pending proposal without running its action', '{"type":"object","properties":{"decisionNote":{"type":"string"}}}')
ON CONFLICT (object_type_id, api_name) DO NOTHING;
