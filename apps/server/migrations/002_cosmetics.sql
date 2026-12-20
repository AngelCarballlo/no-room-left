CREATE TABLE IF NOT EXISTS arena_wallets (
 account_id uuid PRIMARY KEY REFERENCES arena_accounts(id) ON DELETE CASCADE,
 balance int NOT NULL DEFAULT 0 CHECK (balance BETWEEN 0 AND 1000000)
);
CREATE TABLE IF NOT EXISTS arena_inventory (
 account_id uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 sku text NOT NULL,
 PRIMARY KEY (account_id,sku)
);
CREATE TABLE IF NOT EXISTS arena_equipped (
 account_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('skin','emote','dance','icon','victory-effect')),
 sku text NOT NULL,
 PRIMARY KEY (account_id,kind),
 FOREIGN KEY (account_id,sku) REFERENCES arena_inventory(account_id,sku) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS arena_wallet_ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 kind text NOT NULL,
 sku text,
 recipient_id uuid REFERENCES arena_accounts(id) ON DELETE SET NULL,
 operation_key uuid,
 match_id uuid REFERENCES arena_matches(id),
 coins int NOT NULL,
 balance_after int NOT NULL CHECK (balance_after BETWEEN 0 AND 1000000),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (
  (kind='match-reward' AND coins>0 AND match_id IS NOT NULL AND operation_key IS NULL AND sku IS NULL AND recipient_id IS NULL)
  OR (kind IN ('purchase','gift') AND coins<0 AND operation_key IS NOT NULL AND match_id IS NULL AND sku IS NOT NULL)
 ),
 UNIQUE (account_id, operation_key),
 UNIQUE (account_id, match_id)
);
CREATE INDEX IF NOT EXISTS arena_wallet_ledger_actor ON arena_wallet_ledger (account_id,created_at DESC);
CREATE INDEX IF NOT EXISTS arena_wallet_ledger_recipient ON arena_wallet_ledger (recipient_id,created_at DESC) WHERE kind='gift';
