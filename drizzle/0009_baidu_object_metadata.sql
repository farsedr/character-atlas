CREATE TABLE atlas_baidu_objects (
  owner_id TEXT NOT NULL,
  object_key TEXT NOT NULL,
  baidu_uk TEXT NOT NULL,
  remote_path TEXT NOT NULL,
  fs_id TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL,
  mime TEXT NOT NULL,
  md5 TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(owner_id, object_key)
);
--> statement-breakpoint
CREATE INDEX atlas_baidu_objects_age ON atlas_baidu_objects(owner_id, created_at);
