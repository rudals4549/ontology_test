-- 05-manufacturing-intervention-actions.sql
-- action_type rows for the fermentation interventions: Batch.placeOnHold, Batch.extendRest, Batch.scheduleEarlyTransfer.
-- Additive and idempotent (no DROP): safe to apply on top of the 03/04 files.
--   pnpm run-sql sql/05-manufacturing-intervention-actions.sql
-- Handlers: apps/ontology/src/actions/manufacturing/batch{PlaceOnHold,ExtendRest,ScheduleEarlyTransfer}.ts.
-- Keep each parameter_schema in sync with its handler's params type.

INSERT INTO manufacturing.action_type (id, object_type_id, api_name, name, description, parameter_schema) VALUES
  ('4d7135dc-2df4-4fdb-b0f9-a11016f56f81', '5dfc3a86-5d86-432d-8beb-d1f22cb8def6', 'placeOnHold', 'Place On Hold',
   'Set a fermenting or conditioning batch to onHold, recording the reason',
   '{"type":"object","properties":{"reason":{"type":"string","minLength":1}},"required":["reason"]}'),
  ('38f18d06-175e-45c5-9356-54868bda88a7', '5dfc3a86-5d86-432d-8beb-d1f22cb8def6', 'extendRest', 'Extend Rest',
   'Push this batch''s planned transfer later by a number of days. Only this batch changes: other batches are not re-planned',
   '{"type":"object","properties":{"additionalDays":{"type":"integer","minimum":1}},"required":["additionalDays"]}'),
  ('51642e0c-6200-4a91-a9c3-cd40083a8f81', '5dfc3a86-5d86-432d-8beb-d1f22cb8def6', 'scheduleEarlyTransfer', 'Schedule Early Transfer',
   'Move this batch''s planned transfer earlier. Does not check that a vessel is available at the new time',
   '{"type":"object","properties":{"plannedAt":{"type":"string","format":"date-time"}},"required":["plannedAt"]}')
ON CONFLICT (object_type_id, api_name) DO NOTHING;
