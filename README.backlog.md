# Backlog

`createTransfer` 主線（驗證 → claim → `FOR UPDATE` → 成功/餘額不足同一 `tx` 寫帳並 `completeKey` → COMPLETED 重放）已可 demo。下列是稍後跟進，**不要在主線未穩時開階段 4**。

---

## createTransfer 清理

- [ ] COMPLETED 重放區塊的死註解拿掉
- [ ] 失敗 `errorBody` 不要把內部用的 `failed: true` 寫進 `response_body` / 400 JSON。存與回傳只用 `{ apiCode, message, requestId }`；`failed` 僅當 `$transaction` return 的判別欄
- [ ] 來源錢包 `FROZEN` 時 `updateMany` 也是 `count !== 1`，現在 `failure_reason` 一律 `Insufficient balance`。應能區分餘額不足 vs 非 ACTIVE
- [ ] `findUnique` 已帶 `currency`，後面再比一次幣別可刪
- [ ] COMPLETED 重放 `JSON.parse` 包 try/catch，壞掉的 `response_body` 不要變 500

## createTransfer 已知縫（刻意延後）

- [ ] 目標錢包 `count !== 1`（claim 後才被凍結）仍 `throw`：來源扣款 rollback，key 停在 `PROCESSING`，retry 409。若要關這條，需在撤回扣款的前提下把失敗 complete 進可 commit 的路徑，不能只在 throw 前用 `tx` complete（throw 會連 COMPLETED 一起 rollback）
- [ ] `response_code`：schema 有欄位，`completeKey` 可寫，重放尚未用來還原 HTTP status
- [ ] `PROCESSING` 409 尚未帶 `transactionId`（或其它可查進度的 id）

## 冪等（deposit / withdraw / 練習 API）

- [ ] `depositToWallet` / `withdrawFromWallet` 的 `completeKey` 仍在 `$transaction` 外、走 `this.prisma`。成功路徑應比照轉帳：組 payload → `completeKey(..., tx)` → return
- [ ] 儲值/提領成功 body 仍是 `{ message, result }`，與轉帳的 `{ id, status, amount, ... }` 不對齊
- [ ] 提領 `count !== 1` 仍可能丟純字串 exception，沒有 `apiCode`
- [ ] 儲值/提領失敗（錢包非 ACTIVE 等）`throw` 在 tx 內會 rollback 帳務，key 可能停在 `PROCESSING`
- [ ] 練習用 `GET /idempotency`：`completeKey` handler 缺 `@Post()`；主線穩定後考慮刪掉這組練習路由
- [ ] README 3C：冪等列至少保留 24 小時；尚未做 TTL / 清理 job（不要做成 30 秒 Redis-only）

## 階段 3 還沒做

- [ ] **3D** `recomputeBalance(walletId)`：ledger 加總對 `wallets.balance`，給之後測試用
- [ ] `GET /transactions/:id`（README / 前端文件有列，尚未實作）
- [ ] Swagger：`X-Idempotency-Key` `@ApiHeader`；文件寫 `GET /me`，實際是 `GET /auth/me`

## 測試（階段 5，主菜穩了再寫）

- [ ] 同一 `X-Idempotency-Key` 連打兩次只扣一次
- [ ] 同 key 不同 payload → 409 mismatch
- [ ] 餘額不足：FAILED 列 + 重放仍 400、不重複寫失敗
- [ ] 幣別不同、自己轉自己、錢包凍結
- [ ] 併發：同一錢包餘額只夠一筆時，多槍只有一筆 SUCCEEDED
- [ ] 對帳：`recomputeBalance` 與 balance 一致

## 不做（直到 3C/3D 收完）

階段 4：匯率 quote、`POST /fx/transfers`、BullMQ worker、webhook。
