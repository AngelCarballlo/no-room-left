CREATE TABLE IF NOT EXISTS arena_accounts (
 id uuid PRIMARY KEY,
 alias text NOT NULL CHECK (alias COLLATE "C" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$'),
 alias_key text NOT NULL UNIQUE,
 password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS arena_sessions (
 digest text PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS arena_sessions_expiry ON arena_sessions (expires_at);
CREATE TABLE IF NOT EXISTS arena_matches (
 id uuid PRIMARY KEY,
 mode text NOT NULL CHECK (mode IN ('2v2','3v3')),
 winner smallint NOT NULL CHECK (winner IN (0,1)),
 ended_at timestamptz NOT NULL,
 seconds int NOT NULL CHECK (seconds >= 0)
);
CREATE TABLE IF NOT EXISTS arena_match_players (
 match_id uuid NOT NULL REFERENCES arena_matches(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 team smallint NOT NULL CHECK (team IN (0,1)),
 hero text NOT NULL,
 kills int NOT NULL CHECK (kills >= 0),
 deaths int NOT NULL CHECK (deaths >= 0),
 PRIMARY KEY (match_id,account_id)
);
CREATE INDEX IF NOT EXISTS arena_match_players_account ON arena_match_players (account_id);
CREATE TABLE IF NOT EXISTS arena_friendships (
 lo uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 hi uuid NOT NULL REFERENCES arena_accounts(id) ON DELETE CASCADE,
 requester uuid NOT NULL,
 accepted boolean NOT NULL DEFAULT false,
 PRIMARY KEY (lo,hi),
 CHECK (lo < hi AND requester IN (lo,hi))
);
CREATE INDEX IF NOT EXISTS arena_friendships_hi ON arena_friendships (hi);
