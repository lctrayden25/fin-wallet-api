# FinWallet API

全功能虛擬錢包與即時匯率轉帳系統。

這是一份給 Fintech 面試用的後端作品集專案說明。目標不是堆疊最多套件，而是證明你能處理金融系統最常見的痛點：**高併發交易、資料絕對一致性、冪等、匯率時效、可追蹤的帳務紀錄**。

---

## 1. 專案定位

### 要解決什麼

| 痛點           | 作品集必須證明什麼                              |
| -------------- | ----------------------------------------------- |
| 帳務算錯       | 金額只用 `Decimal` / `Numeric`，不用 JS 浮點數  |
| 轉帳一半成功   | 扣款與入帳在同一個 DB transaction，失敗全部回滾 |
| 連點兩次扣兩次 | 持久化 `X-Idempotency-Key`，相同請求只會執行一次  |
| 餘額不夠卻超賣 | 併發 10 筆、餘額只夠 1 筆時，只會成功 1 筆      |
| 跨境匯率漂移   | 先鎖定 quote，再依該匯率非同步執行              |
| 出事無法追查   | 不可變流水帳 + 結構化交易 log                   |

### 面試時怎麼講

> 這是一個有雙分錄、DB 事務、持久冪等、可證明不會超賣的錢包 API。同幣種轉帳同步保證一致性；跨境用匯率 quote + queue 延後處理，失敗可重試且不會重複入帳。

### 範圍切法（先做主菜）

**MVP（必須做完，這是面試主菜）**

1. 註冊 / 登入 / JWT
2. 開錢包、儲值、提領
3. 同幣種轉帳（DB transaction + 悲觀鎖）
4. 持久冪等
5. 雙分錄流水
6. 併發測試：餘額只夠 1 筆、同時打 10 槍

**加分層（主菜穩定後再做）**

7. 匯率快取 + quote
8. BullMQ 跨境轉帳
9. Webhook 通知（可選 Socket.io 當線上 UX）
10. Docker Compose 一鍵啟動
11. Swagger / OpenAPI

**刻意延後（寫進 README 當取捨即可）**

- 完整 2FA / TOTP
- RabbitMQ（已有 Redis + BullMQ 就夠）
- AWS / RDS 正式部署
- KYC / AML 實作
- 真實卡號 / PCI 範圍

---

## 2. 技術選型

只選面試講得清楚、而且真的會碰到的工具。不要 Serializable + Redlock + Queue 全開。

| 分類     | 技術                         | 用途                          | 為什麼這樣選                           |
| -------- | ---------------------------- | ----------------------------- | -------------------------------------- |
| 框架     | NestJS + TypeScript          | Module / Service / Controller | 強型別、模組化，接近金融後端常見結構   |
| 金額計算 | Decimal.js                   | 手續費、匯率、入帳金額        | 禁止 `0.1 + 0.2` 這類浮點誤差          |
| 主資料庫 | PostgreSQL + Prisma          | 帳戶、錢包、流水、冪等紀錄    | 用 DB transaction 保證 ACID            |
| 快取     | Redis                        | 匯率快取、熱點冪等查詢        | 降外部 API 壓力，不是帳務唯一真相      |
| 佇列     | BullMQ                       | 跨境轉帳、重試                | 已有 Redis，不必再加 RabbitMQ          |
| 驗證     | Passport.js + JWT + Argon2   | 註冊登入、密碼雜湊            | Argon2 是高強度密碼雜湊                |
| 防護     | helmet + rate limit          | HTTP 標頭、防刷 API           | 基礎資安，面試一定會問                 |
| 文件     | `@nestjs/swagger`            | OpenAPI                       | Fintech 重視對接規格                   |
| 測試     | Jest                         | 單元測試 + 併發整合測試       | 用真實 Postgres，不要只 mock Prisma    |
| 通知     | Webhook 為主；Socket.io 可選 | 轉帳結果                      | 支付公司契約是 webhook，不是 WebSocket |
| 容器     | Docker Compose               | API + Postgres + Redis        | 本地可重現，部署先求一鍵起得來         |

### 一致性策略（面試必講）

```
同幣種、同步 API
  → PostgreSQL 悲觀鎖 SELECT FOR UPDATE
  → 依 wallet id 排序後上鎖，避免死鎖
  → 同一個 transaction 寫分錄 + 更新餘額

跨境、需呼叫外部匯率 / 需重試
  → 先建立 PENDING 交易與匯率 quote
  → 丟進 BullMQ
  → Worker 依 quote 執行，失敗重試，全程走同一個 X-Idempotency-Key

分散式鎖 Redlock
  → 本專案不做為主路徑
  → 單庫單服務用 DB 行鎖就夠，面試時能講「為什麼不用」比「我有用」更加分
```

### 明確不採用

| 不採用                            | 原因                              |
| --------------------------------- | --------------------------------- |
| JS `number` 算錢                  | 浮點誤差不可接受                  |
| `wallets.balance += x` 當唯一帳本 | 無法對帳，面試會被追問            |
| Redis 30 秒當唯一冪等             | TTL 過期後同一把 key 會重複扣款   |
| RabbitMQ + BullMQ 並存            | 故事一樣，維護成本加倍            |
| 每個請求都 Serializable isolation | 先用行鎖，必要時再升級            |
| 執行當下才抓即時匯率              | 匯率會變；必須先 quote 再 execute |

---

## 3. 帳務模型

餘額可以快取，**流水才是真相**。

### 3.1 表設計

對應 `prisma/schema.prisma`。餘額在 `wallets.balance` 快取；對帳與爭議以 `ledger_entries` 為準。

```mermaid
erDiagram
  Users ||--o{ Wallets : "user_id"
  Users ||--o{ IdempotencyKeys : "user_id"
  Wallets ||--o{ Transactions : "source_wallet_id"
  Wallets ||--o{ Transactions : "target_wallet_id"
  Wallets ||--o{ LedgerEntries : "wallet_id"
  Transactions ||--o{ LedgerEntries : "transaction_id"
  FxQuotes ||--o{ Transactions : "fx_quote_id"
```

#### 關聯總表

| 來源欄位 | 指向 | 基數 | 用途 |
| -------- | ---- | ---- | ---- |
| `wallets.user_id` | `users.id` | N : 1 | 錢包屬於哪個使用者 |
| `idempotency_keys.user_id` | `users.id` | N : 1 | 這把冪等 key 的範圍限於該使用者 |
| `transactions.source_wallet_id` | `wallets.id` | N : 1，可空 | 錢從哪裡出去（儲值為空） |
| `transactions.target_wallet_id` | `wallets.id` | N : 1，可空 | 錢進到哪裡（提領為空） |
| `transactions.fx_quote_id` | `fx_quotes.id` | N : 1，可空 | 跨境交易鎖定的匯率；同幣種為空 |
| `ledger_entries.transaction_id` | `transactions.id` | N : 1 | 這筆分錄屬於哪一筆業務交易 |
| `ledger_entries.wallet_id` | `wallets.id` | N : 1 | 這筆分錄實際異動哪個錢包 |

`transactions` 的來源／去向都指向 `wallets`，Prisma relation 名稱分別是 `SourceWallet`、`TargetWallet`。

---

#### Schema: `Users`

登入帳號。一個 user 可有多個錢包（每幣別一張）、多筆冪等紀錄。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `id` | UUID | PK | 使用者主鍵。被 `wallets.user_id`、`idempotency_keys.user_id` 參照 |
| `email` | VARCHAR | UNIQUE | 登入帳號，全表不可重複 |
| `password_hash` | VARCHAR | | Argon2 雜湊後的密碼，禁止存明文 |
| `created_at` | TIMESTAMPTZ | 預設 `now()` | 註冊時間 |

**回指：** `wallets` → `wallets`；`idempotency_keys` → `idempotency_keys`。

---

#### Schema: `Wallets`

某個使用者、某個幣別的錢包。`balance` 是快取餘額；真相是該錢包所有 `ledger_entries` 的 credit − debit。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `id` | UUID | PK | 錢包主鍵。被 `transactions.source_wallet_id`、`transactions.target_wallet_id`、`ledger_entries.wallet_id` 參照 |
| `user_id` | UUID | FK → `users.id` | 所屬使用者 |
| `currency` | CHAR(3) | | ISO 4217，例如 `TWD` / `USD` / `HKD` |
| `balance` | DECIMAL(18, 4) | | 快取餘額。禁止 FLOAT |
| `status` | ENUM `WalletStatus` | 預設 `ACTIVE` | `ACTIVE`：可進出帳；`FROZEN`：拒絕轉出 |

**唯一約束：** `@@unique([user_id, currency])` — 同一人同一幣別只能有一張錢包。

**回指：** `user` → `users`；`sourceWallet` / `targetWallet` → `transactions`；`ledger_entries` → `ledger_entries`。

---

#### Schema: `Transactions`

一筆業務交易。儲值、提領、同幣轉帳、跨境轉帳各一列。借貸明細不寫在這裡，寫在 `ledger_entries`。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `id` | UUID | PK | 交易主鍵。被 `ledger_entries.transaction_id` 參照 |
| `type` | ENUM `TransactionType` | | `DEPOSIT` 儲值；`WITHDRAWAL` 提領；`TRANSFER` 同幣轉帳；`FX_TRANSFER` 跨境 |
| `status` | ENUM `TransactionStatus` | 預設 `PENDING` | `PENDING` → `PROCESSING` → `SUCCEEDED` / `FAILED` |
| `source_wallet_id` | UUID NULL | FK → `wallets.id`（`SourceWallet`） | 出帳錢包。`DEPOSIT` 為空 |
| `target_wallet_id` | UUID NULL | FK → `wallets.id`（`TargetWallet`） | 入帳錢包。`WITHDRAWAL` 為空 |
| `amount` | DECIMAL(18, 4) | | 源幣別金額（轉出、儲值或提領的面額） |
| `fx_quote_id` | UUID NULL | FK → `fx_quotes.id` | 跨境才有；同幣種交易必須為空 |
| `fee_amount` | DECIMAL(18, 4) | | 手續費。MVP 可為 0 |
| `failure_reason` | TEXT NULL | | 失敗原因，僅 `FAILED` 時有值 |
| `created_at` | TIMESTAMPTZ | 預設 `now()` | 建立時間 |
| `updated_at` | TIMESTAMPTZ | `@updatedAt` | 狀態變更時間 |

**回指：** `source_wallet` / `target_wallet` → `wallets`；`fx_quote` → `fx_quotes`；`ledger_entries` → `ledger_entries`。

---

#### Schema: `LedgerEntries`（不可變分錄）

一筆 `transactions` 對應多筆借貸。寫入後禁止改金額或方向。對帳：同一交易 debit 總和 = credit 總和；錢包 `balance` 應等於該錢包所有 credit − debit。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `id` | UUID | PK | 分錄主鍵 |
| `transaction_id` | UUID | FK → `transactions.id` | 所屬業務交易。一筆交易多筆分錄 |
| `wallet_id` | UUID | FK → `wallets.id` | 這筆分錄實際加減的錢包 |
| `direction` | ENUM `Direction` | | `DEBIT`：錢包減少；`CREDIT`：錢包增加 |
| `amount` | DECIMAL(18, 4) | | 永遠為正數；加減由 `direction` 決定 |
| `currency` | CHAR(3) | | 該分錄幣別，通常等於該錢包的 `wallets.currency` |
| `created_at` | TIMESTAMPTZ | 預設 `now()` | 寫入時間 |
| `updated_at` | TIMESTAMPTZ | `@updatedAt` | Prisma 自動欄位。應用層仍視為不可變 |

**回指：** `transaction` → `transactions`；`wallet` → `wallets`。

---

#### Schema: `IdempotencyKeys`

金融冪等必須進資料庫，不能只放 Redis。寫入類 API（儲值、提領、轉帳）帶 `X-Idempotency-Key` header，先插入本表再執行業務。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `key` | UUID | 複合 PK 的一部分 | request header `X-Idempotency-Key`，由 **client 產生**，不可用 DB `@default` |
| `user_id` | UUID | 複合 PK 的一部分；FK → `users.id` | 冪等範圍限於該使用者 |
| `request_hash` | VARCHAR(64) | | 請求 payload 的 hash。同一 key 換 payload 回 `409 CONFLICT` |
| `response_code` | INT NULL | | 完成後存當初的 HTTP status，重放時沿用 |
| `response_body` | JSON NULL | | 完成後存當初回應，重放時直接回這份 |
| `status` | ENUM `IdempotencyKeyStatus` | 預設 `PROCESSING` | `PROCESSING`：執行中；`COMPLETED`：可重放結果 |
| `created_at` | TIMESTAMPTZ | 預設 `now()` | 寫入時間。清理過期列時用它判斷 |

**主鍵：** `@@id([user_id, key])` — 同一個 user 同一把 key 只能有一列。不同 user 可以使用同一把 key。不要把 `key` 單獨設成全域 `@id`。

**不是欄位：** 保留期限是清理政策，至少 24 小時、建議 7 天。排程刪 `created_at` 過期的列即可。

**回指：** `user` → `users`。本表不直接 FK 到 `transactions`；重放時從 `response_body` 拿當初的交易結果。

---

#### Schema: `FxQuotes`

跨境轉帳先鎖定匯率，再依這張 quote 執行。過期或已消耗的 quote 不可再用。

| 欄位 | 型別 | 約束 | 用途 |
| ---- | ---- | ---- | ---- |
| `id` | UUID | PK | quote 主鍵。被 `transactions.fx_quote_id` 參照 |
| `base_currency` | CHAR(3) | | 源幣別，例如 `TWD` |
| `quote_currency` | CHAR(3) | | 目標幣別，例如 `USD` |
| `rate` | DECIMAL(18, 4) | | 鎖定匯率：1 `base` = `rate` `quote` |
| `fee_bps` | INT | | 手續費基點，例如 `50` = 0.50% |
| `expires_at` | TIMESTAMP | | 過期時間，建議建立後 30–60 秒 |
| `consumed_at` | TIMESTAMP NULL | | 被一筆 `FX_TRANSFER` 使用的時間。一張 quote 只能用一次；未使用為空 |

**回指：** `transactions` → `transactions`（一張 quote 理論上只會被一筆交易消耗）。

### 3.2 同幣種轉帳範例

A 轉 100 TWD 給 B，手續費 0（MVP 可先 0）：

```
transaction: TRANSFER / 100 TWD / SUCCEEDED

ledger_entries:
  A  DEBIT   100 TWD   （A 錢包減少）
  B  CREDIT  100 TWD   （B 錢包增加）
```

不變條件：

1. 同一筆 transaction 的 debit 總和 = credit 總和
2. 錢包 `balance` = 該錢包所有 credit − 所有 debit
3. 任何失敗都整筆 rollback，不留半邊分錄

### 3.3 跨境轉帳範例（加分層）

A 用 3300 TWD 轉給 B 的 USD 錢包，quote rate = 33，fee = 0：

```
transaction: FX_TRANSFER / PENDING → PROCESSING → SUCCEEDED
fx_quote: TWD → USD, rate 33, 60s TTL

ledger_entries:
  A  DEBIT    3300 TWD
  B  CREDIT     100 USD
```

不同幣別不必在同一列加總，但必須能從 quote 推回兩邊金額，並寫清 rounding 規則。

---

## 4. API 規格（先定契約）

所有寫入類轉帳 / 儲值 / 提領都要帶：

```http
X-Idempotency-Key: <client-generated-uuid>
Authorization: Bearer <jwt>
```

| Method | Path                       | 說明               | 階段 |
| ------ | -------------------------- | ------------------ | ---- |
| `POST` | `/auth/register`           | 註冊               | 2    |
| `POST` | `/auth/login`              | 登入，回 JWT       | 2    |
| `GET`  | `/me`                      | 當前使用者         | 2    |
| `POST` | `/wallet`                 | 開指定幣別錢包     | 3    |
| `GET`  | `/wallet`                 | 我的所有錢包列表       | 3    |
| `GET`  | `/wallet/user/:userId`    | 指定用戶錢包       |3 |
| `GET`  | `/wallet/:id`             | 單一錢包 + 餘額    | 3    |
| `POST` | `/wallet/:id/deposits`    | 虛擬儲值           | 3    |
| `POST` | `/wallet/:id/withdrawals` | 虛擬提領           | 3    |
| `POST` | `/wallet/:id/transfers`    | 同幣種轉帳         | 3    |
| `GET`  | `/transactions/:id`        | 查交易狀態         | 3    |
| `GET`  | `/fx/quote`                | 鎖定匯率 quote     | 4    |
| `POST` | `/fx/transfers`            | 跨境轉帳（入佇列） | 4    |
| `POST` | `/webhooks/test`           | 本地驗簽用（可選） | 4    |

### 同幣種轉帳請求

```json
{
  "targetWalletId": "uuid",
  "amount": "100.00"
}
```

### 同幣種轉帳回應

```json
{
  "id": "uuid",
  "status": "SUCCEEDED",
  "amount": "100.00",
  "currency": "TWD"
}
```

冪等行為：

1. 第一次：執行並存 `PROCESSING` → 完成後存回應
2. 進行中再打同一把 key：回 `409` 或 `202` + 現有交易 id
3. 已完成再打同一把 key + 相同 payload：回當初那份回應
4. 同一把 key 但 payload 不同：回 `409 CONFLICT`

---

## 5. 開發流程（一步一步）

採取一階段一階段推進。每一階段結束都要能演示，不要六個階段同時半套。

建議時程 **22 天 MVP + 加分**，不是把 2FA、AWS、Socket.io 全塞進 25 天。

---

### 階段 0：建立專案骨架（Day 0，約半天）

**做什麼**

1. 建立獨立 repo（不要放在 BGCA 專案裡）
2. `nest new finwallet-api`
3. 加上 Prisma、PostgreSQL、Redis 的 docker-compose
4. 設定 ESLint / Prettier / 環境變數範本
5. 掛上 `@nestjs/swagger`

**完成定義**

- `docker compose up` 能起 Postgres + Redis
- `GET /health` 回 200
- Swagger UI 打得開

---

### 階段 1：系統設計落地成 Schema（Day 1–2）

對應原計畫 Day 1–3，但先把雙分錄與冪等表一次建好。

**步驟**

1. 把第 3 節的表寫成 `prisma/schema.prisma`
2. `balance`、`amount`、`rate` 全部用 `Decimal`，不要 `Float`
3. 加上必要 index：`wallets(user_id, currency)`、`ledger_entries(wallet_id)`、`idempotency_keys(user_id, key)`
4. 跑第一版 migration
5. 在 README 畫一張轉帳時序（見下方 mermaid）

```mermaid
sequenceDiagram
  participant C as Client
  participant API as NestJS
  participant DB as PostgreSQL
  C->>API: POST /transfers + X-Idempotency-Key
  API->>DB: INSERT idempotency_keys (PROCESSING)
  alt key 已存在且 payload 相同
    API-->>C: 回先前結果或 202
  else key 已存在且 payload 不同
    API-->>C: 409 CONFLICT
  else 新請求
    API->>DB: BEGIN
    API->>DB: SELECT wallets FOR UPDATE（id 排序）
    API->>DB: 檢查餘額 / 幣別 / 狀態
    API->>DB: INSERT transaction + ledger_entries
    API->>DB: UPDATE 兩個 wallet.balance
    API->>DB: COMMIT
    API->>DB: 更新 idempotency 回應
    API-->>C: 200 SUCCEEDED
  end
```

**完成定義**

- migration 可重跑
- 文件裡寫清不變條件（借貸平衡、餘額可從流水重算）

---

### 階段 2：身份驗證與安全基石（Day 3–5）

**步驟**

1. `POST /auth/register`：email 正規化、Argon2 雜湊
2. `POST /auth/login`：簽發 JWT（access token；refresh 可第二輪再做）
3. JWT Guard 保護錢包與轉帳 API
4. `helmet` 保護 HTTP 標頭
5. 全站 rate limit；登入端點更嚴（例如每 IP 每分鐘 5 次）
6. 統一錯誤格式：`{ code, message, requestId }`
   - **已做：** `RequestIdMiddleware`（每個請求產生 / 傳遞 request id，寫入 `x-request-id`）
   - **backlog：** Exception Filter（`@Catch()` + `useGlobalFilters`）。登入 / JWT 時再做，把 Nest 預設 `{ statusCode, message, error }` 收成三欄。Service 繼續 `throw HttpException`，不要在 controller 組 JSON。
7. 密碼、token 禁止寫進 log

**完成定義**

- 未帶 JWT 打 `/wallets` 回 401
- 錯誤密碼不會洩漏「email 是否存在」以外的多餘資訊（可接受統一 `INVALID_CREDENTIALS`）
- 2FA 先在文件寫「下一步做 TOTP」，本階段不做完

---

### 階段 3：核心帳務（Day 6–12）— 整份履歷的主菜

這階段沒做穩，後面匯率與佇列都不要開始。

#### 3A. 錢包與儲值 / 提領

1. 開錢包：同一 user + currency 不可重複
2. 儲值：寫 `DEPOSIT` transaction + 一筆 `CREDIT` ledger + 增加 balance
3. 提領：餘額不足拒絕；成功則 `DEBIT` + 減少 balance
4. 金額用 Decimal.js，字串進、字串出（避免 JSON number 精度問題）

#### 3B. 同幣種轉帳

1. 驗證：兩個錢包存在、同幣別、不是自己轉自己、金額 > 0、錢包 `ACTIVE`
2. `$transaction` 內依 `wallet.id` **升冪排序** 後 `SELECT FOR UPDATE`
3. 再讀餘額，不夠就 rollback 並標記 `FAILED`
4. 寫 transaction + 兩筆 ledger + 更新兩個 balance
5. 任一步失敗全部回滾

#### 3C. 持久冪等

1. 進入轉帳前先插入 `idempotency_keys`
2. unique 衝突時去讀舊紀錄，依第 4 節規則回應
3. Redis 可當熱快取，**DB 才是準**
4. 過期時間至少 24 小時，不要 30 秒

#### 3D. 對帳用查詢

做一支內部 / 測試用 function：`recomputeBalance(walletId)`，用 ledger 加總，跟 `wallets.balance` 比對。之後測試會用到。

**完成定義**

- Postman / Swagger 能完整走：註冊 → 開兩個錢包 → 儲值 → 轉帳 → 雙方餘額正確
- 故意在 transaction 中間丟錯，資料庫沒有殘留半邊分錄
- 同一 `X-Idempotency-Key` 連打兩次，只扣一次錢

---

### 階段 4：即時匯率與跨境轉帳（Day 13–16）

主菜穩定後才做。佇列只留 BullMQ。

#### 4A. 匯率

1. 串免費匯率 API（例如 ExchangeRate-API）
2. 結果快取 Redis，TTL 10 分鐘
3. `GET /fx/quote` 依快取匯率建立 `fx_quotes`，TTL 30–60 秒
4. 文件寫明 rounding：金額先乘匯率，再四捨五入到該幣別小數位（TWD 0 位或 2 位、USD 2 位，專案內選一套並寫死）

#### 4B. 非同步跨境

1. `POST /fx/transfers` 帶 `quoteId`
2. 檢查 quote 未過期、未被用過
3. 建立 `PENDING` transaction，標記 quote 已消耗
4. 丟進 BullMQ
5. Worker：鎖錢包、寫分錄、更新餘額、改 `SUCCEEDED`
6. Worker 失敗：依錯誤分類重試；用同一個 transaction id / idempotency key，禁止重跑出第二筆分錄
7. 通知：先做 webhook（HMAC 簽名 + 重試）；Socket.io 當可選 UX

**完成定義**

- quote 過期後執行會被拒絕
- 同一 quote 不能用兩次
- worker 重試不會重複入帳
- 可用 Redis 看 queue waiting / completed

---

### 階段 5：嚴格測試（Day 17–19）

面試官幾乎一定會問：「你怎麼確保轉帳不會出錯？」用測試回答，不要只用口頭保證。

#### 單元測試

- 手續費計算
- 匯率轉換與 rounding
- 冪等衝突（同 key 不同 payload）
- 餘額不足、幣別不同、錢包凍結

#### 整合 / 併發測試（必做）

環境：docker 裡的真實 PostgreSQL，不要 mock 掉 transaction。

腳本情境：

1. Wallet A 餘額 `100`
2. 同時發出 10 個請求，每個轉 `100` 給 B
3. 斷言：
   - 恰好 1 筆 `SUCCEEDED`
   - 其餘 `FAILED`（餘額不足或未能取得足夠餘額）
   - A 餘額 = 0，B 餘額 = 100
   - A、B 的 ledger 加總等於錢包餘額
   - 沒有超賣

其他整合案例：

- 同一 X-Idempotency-Key 並行打兩次，只成功一次
- 轉帳中途失敗，ledger 筆數為 0
- 跨境 worker 重試，ledger 仍只有一組

**完成定義**

- `npm test` 在 CI / 本地都能跑綠
- README 貼上併發測試怎麼跑

---

### 階段 6：容器化、log、可選部署（Day 20–22）

**步驟**

1. `Dockerfile` 多階段 build
2. `docker-compose.yml`：api / postgres / redis / worker
3. NestJS Logger：每筆交易記 `transactionId`、`userId`、結果、rollback 原因
4. 敏感欄位遮蔽
5. 可選：部署到 Railway / Render，AWS 當加分故事即可

**完成定義**

- 新人 clone 後，照 README 能在 10 分鐘內起服務並打通一筆轉帳
- 失敗交易在 log 找得到、在 DB 對得回來

---

## 6. 專案目錄（目標結構）

```text
finwallet-api/
├── README.md
├── docker-compose.yml
├── Dockerfile
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── auth/
│   ├── wallets/
│   ├── transfers/
│   ├── ledger/
│   ├── fx/
│   ├── idempotency/
│   └── health/
├── test/
│   ├── unit/
│   └── concurrency/
└── docs/
    └── openapi.json   # 也可由 Swagger 自動產生
```

---

## 7. 金額與安全規則（全程遵守）

1. API 的金額欄位用 **string**，例如 `"100.00"`
2. 服務層只用 Decimal.js，最後寫入 Prisma `Decimal`
3. 禁止 `parseFloat`、禁止 JS `number` 做加減
4. 不處理真實卡號；本專案是虛擬餘額，非 PCI 範圍
5. 不在 log 打密碼、JWT、完整 Idempotency 回應裡的敏感資料
6. 錢包凍結後拒絕轉出
7. 對帳以 ledger 為準，發現 balance 不一致要當事故，不要默默改餘額

---

## 8. 面試可以怎麼講

### 30 秒

我做了一個虛擬錢包 API。同幣種轉帳用 Postgres 行鎖保證扣款與入帳同進同退；所有請求帶 X-Idempotency-Key 寫進資料庫，避免重複扣款。餘額是快取，真正的帳本是不可變雙分錄。

### 常被追問

| 問題                           | 你的答案方向                                                  |
| ------------------------------ | ------------------------------------------------------------- |
| 為什麼不用 float？             | 給 `0.1 + 0.2` 的例子，說明金融必須用 Decimal / 最小單位整數  |
| 為什麼有 balance 還要 ledger？ | balance 是讀取效能；對帳、爭議、重算都以流水為準              |
| 為什麼不用 Redlock？           | 單庫單服務，行鎖更單純、正確性更好解釋；鎖服務掛了還可能雙花  |
| 冪等為什麼不放 Redis 30 秒？   | TTL 過期等於沒有冪等；金融要持久化，且同 key 不同 body 要衝突 |
| 10 筆併發怎麼測？              | 講階段 5 的測試：1 成功 9 失敗、ledger 平衡                   |
| 跨境失敗怎麼辦？               | quote 先鎖定；worker 冪等重試；必要時補償，不另開一筆分錄     |
| 匯率變了怎麼辦？               | 不即時抓價執行，而是 quote 有過期時間，過期必須重開           |

---

## 9. 開發順序檢查清單

做的時候由上往下勾。前面沒勾完，不要跳去 Docker / Socket.io。

- [ ] 獨立 repo + NestJS 骨架 + docker-compose（Postgres / Redis）
- [ ] Prisma schema：users / wallets / transactions / ledger_entries / idempotency_keys
- [ ] 註冊、登入、JWT、helmet、rate limit、Argon2
- [ ] 開錢包、儲值、提領
- [ ] 同幣種轉帳 + `SELECT FOR UPDATE` + 雙分錄
- [ ] DB 持久冪等
- [ ] 餘額重算對帳 function
- [ ] 單元測試：Rounding、餘額不足、冪等衝突
- [ ] 併發測試：100 元打 10 槍只成功 1 筆
- [ ] FX quote + Redis 快取
- [ ] BullMQ 跨境 worker + 重試冪等
- [ ] Webhook 通知
- [ ] Swagger 文件完整
- [ ] Dockerfile + compose 一鍵啟動 + 交易 log

---

## 10. 下一步

文件先定案後，實作順序：

1. 獨立建立 `finwallet-api` repo
2. 落地 Prisma schema（第 3 節）
3. 定 Swagger 契約（第 4 節）
4. 從階段 2 身份驗證開始寫程式
