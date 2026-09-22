# Backlog

`createTransfer` 主線（驗證 → claim → `FOR UPDATE` → 成功/餘額不足同一 `tx` 寫帳並 `completeKey` → COMPLETED 重放）已可 demo。儲值 / 提領成功路徑也已對齊轉帳：`$transaction` 內 `completeKey(..., tx)`，成功 body 為 `{ id, status, amount, ... }`。

**3D** `GET /wallet/:id/recompute-balance` 已做（ledger 加總 vs `wallets.balance`）。冪等 COMPLETED 列每天 1:00（HK）清掉 **7 天前** 的紀錄（滿足 README 3C「至少 24 小時」）。

e2e：`POST /auth/login` + 既有 HKD 錢包 `POST /wallet/:id/deposits` 已過；不走 signup。

下列收完前 **不要開階段 4**。

---

## 階段 3 完成定義（還沒驗）

- [ ] 註冊 → 開兩個錢包 → 儲值 → 轉帳 → 雙方餘額正確（Postman 或 e2e）
- [ ] 同一 `X-Idempotency-Key` 連打兩次，只入帳一次
- [ ] 轉帳中途失敗，ledger 沒有半邊分錄

## createTransfer 清理

- [ ] 失敗 `errorBody` 不要把內部用的 `failed: true` 寫進 `response_body` / 400 JSON。存與回傳只用 `{ apiCode, message, requestId }`；`failed` 僅當 `$transaction` return 的判別欄
- [ ] 來源錢包 `FROZEN` 時 `updateMany` 也是 `count !== 1`，現在 `failure_reason` 一律 `Insufficient balance`。應能區分餘額不足 vs 非 ACTIVE
- [ ] `findUnique` 已帶 `currency`，後面再比一次幣別可刪
- [ ] COMPLETED 重放 `JSON.parse` 包 try/catch，壞掉的 `response_body` 不要變 500

## createTransfer 已知縫（刻意延後）

- [ ] 目標錢包 `count !== 1`（claim 後才被凍結）仍 `throw`：來源扣款 rollback，key 停在 `PROCESSING`，retry 409。若要關這條，需在撤回扣款的前提下把失敗 complete 進可 commit 的路徑，不能只在 throw 前用 `tx` complete（throw 會連 COMPLETED 一起 rollback）
- [ ] `response_code`：schema 有欄位，`completeKey` 可寫，重放尚未用來還原 HTTP status
- [ ] `PROCESSING` 409 尚未帶 `transactionId`（或其它可查進度的 id）

## 儲值 / 提領

- [ ] `count !== 1`（錢包非 ACTIVE 等）尚未區分失敗原因；`failure_reason` 仍是空字串
- [ ] tx 內若 `throw`（未走 `return errorBody`），帳務 rollback、key 停在 `PROCESSING`
- [ ] `wallet.service` 裡提領的死註解可刪
- [ ] 練習用 `/idempotency`：handler 沒掛 HTTP method；主線穩定後考慮刪掉這組練習路由

## 階段 3 還沒做

- [ ] `GET /transactions/:id`（README / 前端文件有列，尚未實作）
- [ ] Swagger：儲值 / 提領 / 轉帳補 `X-Idempotency-Key` `@ApiHeader`

## 測試（階段 5，完成定義驗過再寫）

已有：login + deposit 成功路徑（依賴 DB 既有帳號與 HKD 錢包）。

- [ ] 同一 `X-Idempotency-Key` 連打兩次只扣一次
- [ ] 同 key 不同 payload → 409 mismatch
- [ ] 餘額不足：FAILED 列 + 重放仍 400、不重複寫失敗
- [ ] 幣別不同、自己轉自己、錢包凍結
- [ ] 併發：同一錢包餘額只夠一筆時，多槍只有一筆 SUCCEEDED
- [ ] 對帳：`recomputeBalance` 與 balance 一致
- [ ] e2e：提領、轉帳（現在只有 deposit）

## 不做（直到上面完成定義收完）

階段 4：匯率 quote、`POST /fx/transfers`、BullMQ worker、webhook。
