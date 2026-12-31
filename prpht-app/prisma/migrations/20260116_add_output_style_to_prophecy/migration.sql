-- Add output_style column to prophecies table
-- Options: text, carousel, list, cards, stats, summary
ALTER TABLE "prophecies" ADD COLUMN "output_style" TEXT;
