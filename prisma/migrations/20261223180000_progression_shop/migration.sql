-- Add account progression (XP, Points, crowns, equipped items) and the shop / match reward tables.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "xp" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "points" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "crowns" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastDailyBonus" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "equippedTheme" TEXT NOT NULL DEFAULT 'light',
  ADD COLUMN IF NOT EXISTS "equippedBrush" TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS "equippedFrame" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS "equippedTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "equippedEmojis" TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS "equippedPromptPack" TEXT NOT NULL DEFAULT 'default';

CREATE TABLE IF NOT EXISTS "UserUnlock" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserUnlock_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserUnlock_userId_itemId_key" ON "UserUnlock"("userId", "itemId");
CREATE INDEX IF NOT EXISTS "UserUnlock_userId_idx" ON "UserUnlock"("userId");
ALTER TABLE "UserUnlock" ADD CONSTRAINT "UserUnlock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MatchReward" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "roomCode" TEXT,
  "refId" TEXT,
  "xp" INTEGER NOT NULL DEFAULT 0,
  "points" INTEGER NOT NULL DEFAULT 0,
  "crowns" INTEGER NOT NULL DEFAULT 0,
  "breakdown" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MatchReward_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MatchReward_userId_refId_key" ON "MatchReward"("userId", "refId");
CREATE INDEX IF NOT EXISTS "MatchReward_userId_created_at_idx" ON "MatchReward"("userId", "created_at");
ALTER TABLE "MatchReward" ADD CONSTRAINT "MatchReward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
