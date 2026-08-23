-- CreateIndex
CREATE INDEX "IdempotencyKeys_user_id_key_idx" ON "IdempotencyKeys"("user_id", "key");

-- CreateIndex
CREATE INDEX "LedgerEntries_wallet_id_created_at_idx" ON "LedgerEntries"("wallet_id", "created_at");

-- CreateIndex
CREATE INDEX "Wallets_user_id_currency_idx" ON "Wallets"("user_id", "currency");
