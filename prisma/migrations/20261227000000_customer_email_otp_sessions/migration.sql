CREATE TABLE "CustomerOtpChallenge" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailDigest" TEXT NOT NULL,
    "ipDigest" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "resendAfter" TIMESTAMPTZ(3) NOT NULL,
    "consumedAt" TIMESTAMPTZ(3),
    "invalidatedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerOtpChallenge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomerAuthRequest" (
    "id" TEXT NOT NULL,
    "emailDigest" TEXT NOT NULL,
    "ipDigest" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerAuthRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CustomerSession" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CustomerOtpChallenge_emailDigest_createdAt_idx"
    ON "CustomerOtpChallenge"("emailDigest", "createdAt");
CREATE INDEX "CustomerOtpChallenge_ipDigest_createdAt_idx"
    ON "CustomerOtpChallenge"("ipDigest", "createdAt");
CREATE INDEX "CustomerAuthRequest_emailDigest_createdAt_idx"
    ON "CustomerAuthRequest"("emailDigest", "createdAt");
CREATE INDEX "CustomerAuthRequest_ipDigest_createdAt_idx"
    ON "CustomerAuthRequest"("ipDigest", "createdAt");
CREATE UNIQUE INDEX "CustomerSession_tokenHash_key"
    ON "CustomerSession"("tokenHash");
CREATE INDEX "CustomerSession_email_expiresAt_idx"
    ON "CustomerSession"("email", "expiresAt");
CREATE INDEX "CustomerSession_expiresAt_idx"
    ON "CustomerSession"("expiresAt");
