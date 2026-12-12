CREATE TABLE IF NOT EXISTS atlas_access (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT UNIQUE,
  user_id TEXT UNIQUE,
  is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0,1)),
  invite_hash TEXT UNIQUE,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER,
  accepted_at INTEGER,
  revoked_at INTEGER,
  CHECK ((user_id IS NULL) = (email IS NULL)),
  CHECK ((user_id IS NULL) = (accepted_at IS NULL)),
  CHECK (is_owner = 0 OR (user_id IS NOT NULL AND revoked_at IS NULL)),
  CHECK (invite_hash IS NULL OR (user_id IS NULL AND revoked_at IS NULL AND expires_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS atlas_access_owner ON atlas_access(is_owner) WHERE is_owner = 1;
