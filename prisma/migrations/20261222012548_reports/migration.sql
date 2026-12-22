-- CreateTable
CREATE TABLE "ShowcaseDoodle" (
    "id" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "guess" TEXT NOT NULL,
    "strokes" JSONB NOT NULL,
    "ar" DOUBLE PRECISION NOT NULL DEFAULT 1.3333333,
    "created_by_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShowcaseDoodle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoodleLike" (
    "id" TEXT NOT NULL,
    "doodleId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoodleLike_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "reporterId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DoodleLike_doodleId_idx" ON "DoodleLike"("doodleId");

-- CreateIndex
CREATE UNIQUE INDEX "DoodleLike_doodleId_userId_key" ON "DoodleLike"("doodleId", "userId");

-- CreateIndex
CREATE INDEX "Report_status_created_at_idx" ON "Report"("status", "created_at");
