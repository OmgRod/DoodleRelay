-- Affiliate system: per-user referral codes, signup IP hash for alt detection,
-- and referral records with pending/rewarded/rejected status.

ALTER TABLE "User" ADD COLUMN "affiliateCode" TEXT;
ALTER TABLE "User" ADD COLUMN "signupIpHash" TEXT;
CREATE UNIQUE INDEX "User_affiliateCode_key" ON "User"("affiliateCode");

CREATE TABLE "AffiliateReferral" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "xpAwarded" INTEGER NOT NULL DEFAULT 0,
    "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rewarded_at" TIMESTAMP(3),

    CONSTRAINT "AffiliateReferral_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AffiliateReferral_referredUserId_key" ON "AffiliateReferral"("referredUserId");
CREATE INDEX "AffiliateReferral_referrerId_status_idx" ON "AffiliateReferral"("referrerId", "status");
CREATE INDEX "AffiliateReferral_created_at_idx" ON "AffiliateReferral"("created_at");

ALTER TABLE "AffiliateReferral" ADD CONSTRAINT "AffiliateReferral_referrerId_fkey"
    FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AffiliateReferral" ADD CONSTRAINT "AffiliateReferral_referredUserId_fkey"
    FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
