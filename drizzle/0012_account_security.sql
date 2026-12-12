ALTER TABLE atlas_sessions ADD COLUMN verified_at INTEGER;
--> statement-breakpoint
ALTER TABLE atlas_sessions ADD COLUMN last_seen_at INTEGER;
--> statement-breakpoint
ALTER TABLE atlas_sessions ADD COLUMN persistent INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE atlas_sessions ADD COLUMN device_key TEXT;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN note TEXT;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN target_email TEXT;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN otp_hash TEXT;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN otp_expires_at INTEGER;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN otp_sent_at INTEGER;
--> statement-breakpoint
ALTER TABLE atlas_access ADD COLUMN otp_attempts INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE atlas_security_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id TEXT NOT NULL,
 kind TEXT NOT NULL,
 at INTEGER NOT NULL,
 device TEXT NOT NULL,
 device_key TEXT
);
--> statement-breakpoint
CREATE INDEX atlas_security_user_at ON atlas_security_events(user_id, at DESC);
--> statement-breakpoint
CREATE INDEX atlas_security_expiry ON atlas_security_events(at);
--> statement-breakpoint
CREATE INDEX atlas_security_device ON atlas_security_events(user_id, device_key, at);
