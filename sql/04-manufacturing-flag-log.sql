-- 04-manufacturing-flag-log.sql
-- Adds the FlagLog object type (a flag raised on a batch) and the Batch.flag action's metadata.
-- Additive and idempotent (no DROP): safe to apply on top of the 03 seeds.
--   pnpm run-sql sql/04-manufacturing-flag-log.sql
-- Handler: apps/ontology/src/actions/manufacturing/batchFlag.ts (batch.flag). Keep the action's parameter_schema in sync with it.

-- Ids are text domain ids (FL-1, FL-2, ...) drawn from a sequence, per the project convention.
CREATE SEQUENCE IF NOT EXISTS manufacturing.flag_log_id_seq;

CREATE TABLE IF NOT EXISTS manufacturing.flag_log (
  id          TEXT PRIMARY KEY DEFAULT ('FL-' || nextval('manufacturing.flag_log_id_seq')::text),
  batch_id    TEXT NOT NULL REFERENCES manufacturing.batch(id),
  reason      TEXT NOT NULL,
  severity    TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  flagged_by  TEXT NOT NULL,
  flagged_at  TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ
);

ALTER SEQUENCE manufacturing.flag_log_id_seq OWNED BY manufacturing.flag_log.id;

INSERT INTO manufacturing.object_type (id, api_name, name, description, schema, datasource_table) VALUES
  ('d1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'flagLog', 'Flag Log', 'A concern raised on a batch, open until it is resolved or dismissed', 'manufacturing', 'flag_log')
ON CONFLICT (api_name) DO NOTHING;

INSERT INTO manufacturing.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column) VALUES
  ('d0ee0e80-bc4f-4eab-a1d6-9ae0b061c732', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'id', 'ID', 'string', true, false, true, 'id'),
  ('a40f8306-06d7-4ff8-8655-1be3f9ff0084', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'batchId', 'Batch ID', 'string', true, false, false, 'batch_id'),
  ('aee07142-54c7-4f82-853e-23985bc699e6', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'reason', 'Reason', 'string', true, true, false, 'reason'),
  ('b0ed7a2d-95c8-419a-a737-37c0037ae4bf', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'severity', 'Severity', 'enum', true, false, false, 'severity'),
  ('6647eb78-6a19-4c5a-be82-a7508a145481', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'status', 'Status', 'enum', true, false, false, 'status'),
  ('62474a04-610e-4cf2-9cc2-8b28c75325dd', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'flaggedBy', 'Flagged By', 'string', true, false, false, 'flagged_by'),
  ('66e2d5d8-493a-4135-90c9-a45621e8cb04', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'flaggedAt', 'Flagged At', 'datetime', true, false, false, 'flagged_at'),
  ('ba4760ad-bbb4-4c90-bb97-ce274a461112', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', 'resolvedAt', 'Resolved At', 'datetime', false, false, false, 'resolved_at')
ON CONFLICT (object_type_id, api_name) DO NOTHING;

-- FlagLog -> Batch, many flags per batch (same shape as bottlingRun / qualityTest -> batch).
INSERT INTO manufacturing.link (id, api_name, name, inverse_api_name, inverse_name, source_type_id, target_type_id, via_property_id, cardinality) VALUES
  ('476c72b8-a058-4502-b518-e456f672ae4b', 'batch', 'Batch', 'flagLogs', 'Flag Logs', 'd1f33b95-3da4-4cd2-af38-0a3ae3735c2d', '5dfc3a86-5d86-432d-8beb-d1f22cb8def6', 'a40f8306-06d7-4ff8-8655-1be3f9ff0084', 'many_to_one')
ON CONFLICT (id) DO NOTHING;

INSERT INTO manufacturing.action_type (id, object_type_id, api_name, name, description, parameter_schema) VALUES
  ('651d4252-2196-4030-abcf-12669529b624', '5dfc3a86-5d86-432d-8beb-d1f22cb8def6', 'flag', 'Flag', 'Raise a flag on a batch by creating an open FlagLog. The batch status is not changed.',
   '{"type":"object","properties":{"reason":{"type":"string","minLength":1},"severity":{"type":"string","enum":["low","medium","high"]}},"required":["reason","severity"]}')
ON CONFLICT (object_type_id, api_name) DO NOTHING;
