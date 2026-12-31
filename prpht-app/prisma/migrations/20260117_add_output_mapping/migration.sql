-- Add output_mapping column to prophecies table for WYSIWYG field mapping
ALTER TABLE "prophecies" ADD COLUMN "output_mapping" JSONB;

-- Add comment for documentation
COMMENT ON COLUMN "prophecies"."output_mapping" IS 'WYSIWYG mapping of fields to output style slots. JSON structure: { version, style, slots, availableFields }';
