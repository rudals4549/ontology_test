-- 07-manufacturing-brewery.sql
-- Adds a Brewery type to the manufacturing schema and links the existing tanks and lines to it:
--   - brewery table, one default ("original") brewery BREW-1
--   - brewery_id on tank and on line (foreign key to brewery, NOT NULL), every existing row backfilled to BREW-1
--   - metadata: object type `brewery`, its properties, `breweryId` on tank and line, and the links tank -> brewery and line -> brewery
--     (inverse names `tanks` and `lines`)
-- Idempotent: safe to run any number of times (CREATE ... IF NOT EXISTS, ON CONFLICT DO NOTHING, backfill only where brewery_id is
-- NULL, the foreign keys dropped and re-added). It never drops data. Apply on top of any manufacturing seed; re-apply after a seed
-- that DROPs the schema.
--   pnpm run-sql sql/07-manufacturing-brewery.sql
-- A tank or line created after this needs a brewery_id (the column is NOT NULL, and the metadata marks breweryId as required).

-- ============================================================================
-- Brewery table and the default brewery
-- ============================================================================

CREATE TABLE IF NOT EXISTS manufacturing.brewery (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

INSERT INTO manufacturing.brewery (id, name) VALUES
  ('BREW-1', 'Original Brewery')
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- brewery_id on tank and line, backfilled to the default brewery
-- ============================================================================

ALTER TABLE manufacturing.tank ADD COLUMN IF NOT EXISTS brewery_id TEXT;
ALTER TABLE manufacturing.line ADD COLUMN IF NOT EXISTS brewery_id TEXT;

-- Only rows with no brewery yet: a tank or line already moved to another brewery is left alone.
UPDATE manufacturing.tank SET brewery_id = 'BREW-1' WHERE brewery_id IS NULL;
UPDATE manufacturing.line SET brewery_id = 'BREW-1' WHERE brewery_id IS NULL;

ALTER TABLE manufacturing.tank DROP CONSTRAINT IF EXISTS tank_brewery_id_fkey;
ALTER TABLE manufacturing.tank ADD CONSTRAINT tank_brewery_id_fkey FOREIGN KEY (brewery_id) REFERENCES manufacturing.brewery(id);
ALTER TABLE manufacturing.tank ALTER COLUMN brewery_id SET NOT NULL;

ALTER TABLE manufacturing.line DROP CONSTRAINT IF EXISTS line_brewery_id_fkey;
ALTER TABLE manufacturing.line ADD CONSTRAINT line_brewery_id_fkey FOREIGN KEY (brewery_id) REFERENCES manufacturing.brewery(id);
ALTER TABLE manufacturing.line ALTER COLUMN brewery_id SET NOT NULL;

-- ============================================================================
-- Metadata: the Brewery object type and its properties
-- ============================================================================

INSERT INTO manufacturing.object_type (id, api_name, name, description, schema, datasource_table) VALUES
  ('19760fa3-190d-4714-9612-bcfb06ad4f17', 'brewery', 'Brewery', 'A brewery site that owns tanks and bottling lines', 'manufacturing', 'brewery')
ON CONFLICT (api_name) DO NOTHING;

INSERT INTO manufacturing.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column)
SELECT v.id::uuid, ot.id, v.api_name, v.name, 'string', true, v.is_title, v.is_primary_key, v.datasource_column
FROM manufacturing.object_type ot
JOIN (VALUES
  ('5866ceba-1887-4884-b090-cd6c2c6f1527',   'id',   'ID',   false, true,  'id'),
  ('8142305d-0684-485c-ab7b-78270da6e5ed', 'name', 'Name', true,  false, 'name')
) AS v(id, api_name, name, is_title, is_primary_key, datasource_column) ON true
WHERE ot.api_name = 'brewery'
ON CONFLICT (object_type_id, api_name) DO NOTHING;

-- ============================================================================
-- Metadata: breweryId on tank and line
-- ============================================================================

INSERT INTO manufacturing.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column)
SELECT '78c5eb03-7bfa-4730-bebf-4731a5416153'::uuid, ot.id, 'breweryId', 'Brewery', 'string', true, false, false, 'brewery_id'
FROM manufacturing.object_type ot WHERE ot.api_name = 'tank'
ON CONFLICT (object_type_id, api_name) DO NOTHING;

INSERT INTO manufacturing.property (id, object_type_id, api_name, name, data_type, required, is_title, is_primary_key, datasource_column)
SELECT '4835eb6e-1790-4919-ac17-dbc1b58e9919'::uuid, ot.id, 'breweryId', 'Brewery', 'string', true, false, false, 'brewery_id'
FROM manufacturing.object_type ot WHERE ot.api_name = 'line'
ON CONFLICT (object_type_id, api_name) DO NOTHING;

-- ============================================================================
-- Metadata: links (the source holds the foreign key; many tanks / lines per brewery)
-- ============================================================================

INSERT INTO manufacturing.link (id, api_name, name, inverse_api_name, inverse_name, source_type_id, target_type_id, via_property_id, cardinality)
SELECT '0a5e1362-0bc2-4d54-b163-66f7f80839e9'::uuid, 'brewery', 'Brewery', 'tanks', 'Tanks', src.id, tgt.id, p.id, 'many_to_one'
FROM manufacturing.object_type src
JOIN manufacturing.object_type tgt ON tgt.api_name = 'brewery'
JOIN manufacturing.property p ON p.object_type_id = src.id AND p.api_name = 'breweryId'
WHERE src.api_name = 'tank'
ON CONFLICT (id) DO NOTHING;

INSERT INTO manufacturing.link (id, api_name, name, inverse_api_name, inverse_name, source_type_id, target_type_id, via_property_id, cardinality)
SELECT '0e92682d-64bf-463d-be39-4fba87b77473'::uuid, 'brewery', 'Brewery', 'lines', 'Lines', src.id, tgt.id, p.id, 'many_to_one'
FROM manufacturing.object_type src
JOIN manufacturing.object_type tgt ON tgt.api_name = 'brewery'
JOIN manufacturing.property p ON p.object_type_id = src.id AND p.api_name = 'breweryId'
WHERE src.api_name = 'line'
ON CONFLICT (id) DO NOTHING;
