-- 08-access-control.sql
-- Action access control: which callers may run an action, and a log of every decision.
--   - action_type.allowed_callers TEXT[] (NULL or empty = unrestricted)
--   - access_log table (caller_identity, action_type, target_type, target_id, decision allowed/denied, reason, timestamp)
--   - Proposal.approve is restricted to kyungmin-koo and verification-agent
-- Applied to both instance schemas (manufacturing and insurance), because action_type and access_log live in each, like audit_log.
-- Additive and idempotent (no DROP): safe to run any number of times. Re-apply after a seed that DROPs a schema.
--   pnpm run-sql sql/08-access-control.sql
-- Enforced by apps/ontology/src/routes/actions.ts: the caller is the x-caller-identity header ("system" when absent), checked after the
-- action type is resolved and before the body is validated. NOTE: that header is sent by the client and is not authenticated.

-- ----------------------------------------------------------------------------
-- manufacturing
-- ----------------------------------------------------------------------------

-- NULL or an empty list = anyone may call the action.
ALTER TABLE manufacturing.action_type ADD COLUMN IF NOT EXISTS allowed_callers TEXT[];

-- One row per access decision (allowed and denied), like audit_log it is not tied to the objects it names, so it survives their deletion.
CREATE TABLE IF NOT EXISTS manufacturing.access_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_identity TEXT NOT NULL,
  action_type     TEXT NOT NULL,
  target_type     TEXT NOT NULL,
  target_id       TEXT NOT NULL,
  decision        TEXT NOT NULL CHECK (decision IN ('allowed', 'denied')),
  reason          TEXT NOT NULL,
  "timestamp"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_log_timestamp_idx ON manufacturing.access_log ("timestamp");

-- Only these callers may approve a proposal (approving runs the proposed action).
UPDATE manufacturing.action_type
SET allowed_callers = ARRAY['kyungmin-koo', 'verification-agent']
WHERE api_name = 'approve'
  AND object_type_id = (SELECT id FROM manufacturing.object_type WHERE api_name = 'proposal');

-- ----------------------------------------------------------------------------
-- insurance
-- ----------------------------------------------------------------------------

-- NULL or an empty list = anyone may call the action.
ALTER TABLE insurance.action_type ADD COLUMN IF NOT EXISTS allowed_callers TEXT[];

-- One row per access decision (allowed and denied), like audit_log it is not tied to the objects it names, so it survives their deletion.
CREATE TABLE IF NOT EXISTS insurance.access_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_identity TEXT NOT NULL,
  action_type     TEXT NOT NULL,
  target_type     TEXT NOT NULL,
  target_id       TEXT NOT NULL,
  decision        TEXT NOT NULL CHECK (decision IN ('allowed', 'denied')),
  reason          TEXT NOT NULL,
  "timestamp"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_log_timestamp_idx ON insurance.access_log ("timestamp");

-- Only these callers may approve a proposal (approving runs the proposed action).
UPDATE insurance.action_type
SET allowed_callers = ARRAY['kyungmin-koo', 'verification-agent']
WHERE api_name = 'approve'
  AND object_type_id = (SELECT id FROM insurance.object_type WHERE api_name = 'proposal');
