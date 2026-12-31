-- Add output_schema_json column to prophecies table
-- This stores the v2 schema declaration (inferred at creation time)

ALTER TABLE prophecies ADD COLUMN IF NOT EXISTS output_schema JSONB;

-- Add comment
COMMENT ON COLUMN prophecies.output_schema IS 'Output schema declaration (v2) - JSON structure: { version: 1, fields: [{ key, type, description, itemSchema?, optional? }] }';
