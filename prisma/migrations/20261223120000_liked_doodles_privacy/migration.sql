-- Add a privacy setting for likes: when false, liking a doodle does not notify its creator.
ALTER TABLE "User" ADD COLUMN "likesPublic" BOOLEAN NOT NULL DEFAULT true;
