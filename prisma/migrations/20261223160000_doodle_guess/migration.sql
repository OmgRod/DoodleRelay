-- Add an optional final guess to doodles and copy it from matching showcase doodles.
ALTER TABLE "Doodle" ADD COLUMN IF NOT EXISTS "guess" TEXT;

UPDATE "Doodle" d
SET "guess" = s."guess"
FROM "ShowcaseDoodle" s
WHERE d."guess" IS NULL
  AND d."room_code" = 'SHOWCASE'
  AND d."prompt" = s."prompt";
