-- 06-manufacturing-proposal-escalation.sql
-- Adds the `escalated` Proposal status and the Proposal.escalate action's metadata.
-- Additive and idempotent (no DROP of data): safe to apply on top of the 03/04/05 files.
--   pnpm run-sql sql/06-manufacturing-proposal-escalation.sql
-- Handler: apps/ontology/src/actions/shared/proposalEscalate.ts (proposal.escalate). Keep the parameter_schema in sync with it.
-- An escalated proposal is still open: Proposal.approve and Proposal.reject work on it, so a human can resolve it later.

-- The status CHECK is named proposal_status_check (Postgres' name for the inline CHECK in the 03 files).
ALTER TABLE manufacturing.proposal DROP CONSTRAINT IF EXISTS proposal_status_check;
ALTER TABLE manufacturing.proposal ADD CONSTRAINT proposal_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'escalated'));

INSERT INTO manufacturing.action_type (id, object_type_id, api_name, name, description, parameter_schema) VALUES
  ('757e4295-a3f4-4aa1-99e1-9476db31ed7f', '2ee159a5-4192-4020-8d54-27447f4997a0', 'escalate', 'Escalate Proposal',
   'Escalate a pending proposal to a human reviewer, recording why. The proposal stays open: it can still be approved or rejected',
   '{"type":"object","properties":{"note":{"type":"string","minLength":1}},"required":["note"]}')
ON CONFLICT (object_type_id, api_name) DO NOTHING;
