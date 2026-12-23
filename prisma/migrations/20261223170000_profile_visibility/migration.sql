-- Add a three-way profile visibility setting: public, friends only, or private.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "profileVisibility" TEXT NOT NULL DEFAULT 'public';

UPDATE "User"
SET "profileVisibility" = 'private'
WHERE "isProfilePublic" = false
  AND "profileVisibility" = 'public';
