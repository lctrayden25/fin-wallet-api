/*
  Warnings:

  - Changed the type of `currency` on the `LedgerEntries` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `currency` on the `Wallets` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USD', 'TWD', 'HKD', 'JPY', 'CNY');

-- AlterTable
ALTER TABLE "LedgerEntries"
  ALTER COLUMN "currency" TYPE "Currency" USING "currency"::"Currency";

-- AlterTable
ALTER TABLE "Wallets"
  ALTER COLUMN "currency" TYPE "Currency" USING "currency"::"Currency";
