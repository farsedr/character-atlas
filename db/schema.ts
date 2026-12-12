import { integer, sqliteTable, text, uniqueIndex, index, primaryKey } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
export const labels = sqliteTable("atlas_labels", {
 key:text("key").primaryKey(),dimension:text("dimension").notNull(),name:text("name").notNull(),source:text("source").notNull(),createdAt:text("created_at").notNull(),
 ownerId:text("owner_id"),groupName:text("group_name").notNull().default("新增标签")
});
export const assets = sqliteTable("atlas_assets",{
 id:text("id").primaryKey(),body:text("body").notNull(),originalKey:text("original_key").notNull(),previewKey:text("preview_key").notNull(),mime:text("mime").notNull(),filename:text("filename").notNull(),size:integer("size").notNull(),revision:integer("revision").notNull().default(1),createdAt:text("created_at").notNull(),
 ownerId:text("owner_id"),displayNumber:integer("display_number"),deletedAt:text("deleted_at")
},t=>[uniqueIndex("atlas_owner_number").on(t.ownerId,t.displayNumber).where(sql`deleted_at IS NULL`)]);
export const modelConfig=sqliteTable("atlas_model_config",{ownerId:text("owner_id").primaryKey(),provider:text("provider").notNull(),protocol:text("protocol").notNull(),baseUrl:text("base_url").notNull(),model:text("model").notNull(),keyCipher:text("key_cipher").notNull(),updatedAt:text("updated_at").notNull()});
export const users=sqliteTable("atlas_users",{id:text("id").primaryKey(),email:text("email").notNull().unique(),name:text("name").notNull(),passwordHash:text("password_hash").notNull(),salt:text("salt").notNull(),recoveryHash:text("recovery_hash").notNull(),disabled:integer("disabled").notNull().default(0),createdAt:text("created_at").notNull()});
export const access=sqliteTable("atlas_access",{
 id:text("id").primaryKey(),email:text("email").unique(),userId:text("user_id").unique(),
 isOwner:integer("is_owner").notNull().default(0),inviteHash:text("invite_hash").unique(),
 issuedAt:integer("issued_at").notNull(),expiresAt:integer("expires_at"),acceptedAt:integer("accepted_at"),revokedAt:integer("revoked_at"),
 note:text("note"),targetEmail:text("target_email"),otpHash:text("otp_hash"),otpExpiresAt:integer("otp_expires_at"),otpSentAt:integer("otp_sent_at"),otpAttempts:integer("otp_attempts").notNull().default(0)
},t=>[uniqueIndex("atlas_access_owner").on(t.isOwner).where(sql`is_owner = 1`)]);
export const sessions=sqliteTable("atlas_sessions",{hash:text("hash").primaryKey(),userId:text("user_id").notNull(),createdAt:text("created_at").notNull(),expiresAt:integer("expires_at").notNull(),agent:text("agent").notNull(),
 verifiedAt:integer("verified_at"),lastSeenAt:integer("last_seen_at"),persistent:integer("persistent").notNull().default(1),deviceKey:text("device_key")
});
export const securityEvents=sqliteTable("atlas_security_events",{
 id:integer("id").primaryKey({autoIncrement:true}),userId:text("user_id").notNull(),kind:text("kind").notNull(),at:integer("at").notNull(),device:text("device").notNull(),deviceKey:text("device_key")
},t=>[index("atlas_security_user_at").on(t.userId,t.at.desc()),index("atlas_security_expiry").on(t.at),index("atlas_security_device").on(t.userId,t.deviceKey,t.at)]);
export const limits=sqliteTable("atlas_limits",{key:text("key").primaryKey(),count:integer("count").notNull(),expiresAt:integer("expires_at").notNull()});
export const projects=sqliteTable("atlas_projects",{id:text("id").primaryKey(),ownerId:text("owner_id").notNull(),name:text("name").notNull(),nameKey:text("name_key").notNull().unique(),parentId:text("parent_id"),createdAt:text("created_at").notNull()});

export const analysisSkills=sqliteTable("atlas_analysis_skills",{ownerId:text("owner_id").primaryKey(),name:text("name").notNull(),content:text("content").notNull(),updatedAt:text("updated_at").notNull()});
export const baiduConnections=sqliteTable("atlas_baidu_connections",{ownerId:text("owner_id").primaryKey(),id:text("id").notNull(),baiduUk:text("baidu_uk").notNull(),displayName:text("display_name").notNull(),tokenCipher:text("token_cipher").notNull(),expiresAt:integer("expires_at").notNull(),status:text("status").notNull(),autoBackup:integer("auto_backup").notNull().default(0),updatedAt:text("updated_at").notNull()});
export const baiduOauth=sqliteTable("atlas_baidu_oauth",{stateHash:text("state_hash").primaryKey(),ownerId:text("owner_id").notNull(),expiresAt:integer("expires_at").notNull()});
export const baiduBackups=sqliteTable("atlas_baidu_backups",{taskId:text("task_id").notNull().default(""),taskCreatedAt:text("task_created_at").notNull().default(""),assetId:text("asset_id").primaryKey(),ownerId:text("owner_id").notNull(),connectionId:text("connection_id").notNull(),remotePath:text("remote_path").notNull(),status:text("status").notNull(),uploadId:text("upload_id").notNull().default(""),blockList:text("block_list").notNull().default("[]"),neededParts:text("needed_parts").notNull().default("[]"),nextPart:integer("next_part").notNull().default(0),fsId:text("fs_id").notNull().default(""),error:text("error").notNull().default(""),leaseId:text("lease_id").notNull().default(""),leaseUntil:integer("lease_until").notNull().default(0),updatedAt:text("updated_at").notNull()},t=>[index("atlas_baidu_owner_queue").on(t.ownerId,t.connectionId,t.status,t.leaseUntil)]);

export const backupImports = sqliteTable("atlas_backup_imports", {
 ownerId:text("owner_id").notNull(), batch:text("batch").notNull(), state:text("state").notNull().default("receiving"),
 imported:integer("imported").notNull().default(0), updatedAt:integer("updated_at").notNull()
}, t=>[primaryKey({columns:[t.ownerId,t.batch]})]);

export const baiduObjects = sqliteTable("atlas_baidu_objects", {
 ownerId:text("owner_id").notNull(), objectKey:text("object_key").notNull(), baiduUk:text("baidu_uk").notNull(),
 remotePath:text("remote_path").notNull(), fsId:text("fs_id").notNull().default(""), size:integer("size").notNull(),
 mime:text("mime").notNull(), md5:text("md5").notNull(), createdAt:integer("created_at").notNull()
}, t=>[primaryKey({columns:[t.ownerId,t.objectKey]}),index("atlas_baidu_objects_age").on(t.ownerId,t.createdAt)]);
