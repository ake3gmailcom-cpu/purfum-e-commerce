CREATE TABLE "StoreSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "storeName" TEXT NOT NULL DEFAULT 'AUREL Beauty House',
    "announcement" TEXT NOT NULL DEFAULT 'THOUGHTFUL DELIVERY · ADDIS ABABA, ETHIOPIA',
    "logoUrl" TEXT,
    "supportEmail" TEXT,
    "supportPhone" TEXT,
    "telebirrEnabled" BOOLEAN NOT NULL DEFAULT false,
    "telebirrAccountName" TEXT,
    "telebirrRecipient" TEXT,
    "cbeBirrEnabled" BOOLEAN NOT NULL DEFAULT false,
    "cbeBirrAccountName" TEXT,
    "cbeBirrRecipient" TEXT,
    "bankTransferEnabled" BOOLEAN NOT NULL DEFAULT false,
    "cbeBankAccountName" TEXT,
    "cbeBankAccountNumber" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "StoreSettings" ("id", "updatedAt")
VALUES ('singleton', CURRENT_TIMESTAMP);
