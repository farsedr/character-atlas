import assert from "node:assert/strict";
import fs from "node:fs";
import {DatabaseSync} from "node:sqlite";
import worker from "../dist/server/index.js";
import cloudflare from "../worker/cloudflare.mjs";

// The only database used here is private to this process.
const sql = new DatabaseSync(":memory:");
const migrations = new URL("../drizzle/", import.meta.url);
for (const file of fs.readdirSync(migrations).filter(f => f.endsWith(".sql")).sort()) {
  sql.exec(fs.readFileSync(new URL(file, migrations), "utf8"));
}
const changes = sql.prepare("SELECT changes() AS n");
const DB = {
  prepare(query) {
    const stmt = sql.prepare(query);
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      first(column) {
        const row = stmt.get(...values);
        return column ? row?.[column] ?? null : row ?? null;
      },
      all() {
        const results = stmt.all(...values);
        return {success: true, results, meta: {changes: Number(changes.get().n)}};
      },
      run() { return this.all(); }
    };
  },
  batch(statements) {
    // Keep each batch indivisible, including any SELECTs or RETURNING clauses.
    sql.exec("BEGIN");
    try {
      const results = statements.map(stmt => stmt.run());
      sql.exec("COMMIT");
      return results;
    } catch (err) {
      sql.exec("ROLLBACK");
      throw err;
    }
  }
};
const env = {DB, AI_CONFIG_KEY: Buffer.alloc(32, 7).toString("base64"), BAIDU_PRIMARY: true};
const origin = "https://invitation.test";
const invites = "/api/invitations", sessions = "/api/auth/sessions";
const password = "fixture-password-1234", replacement = "replacement-password-5678";
const clients = new Map();
async function send(path, cookie = "", body, headers = {}) {
  const client = body?.email || cookie;
  if (!clients.has(client)) clients.set(client, "192.0.2." + (clients.size + 1));
  const response = await worker.fetch(new Request(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {origin, cookie, "content-type": "application/json", "cf-connecting-ip": clients.get(client), ...headers},
    body: JSON.stringify(body)
  }), env, {waitUntil() {}});
  const data = await response.json();
  return {path, status: response.status, ok: response.ok, data, cookie: response.headers.get("set-cookie")?.split(";")[0]};
}
async function ok(promise) {
  const r = await promise;
  assert(r.ok, r.path + " failed with " + r.status + " " + (r.data.error || ""));
  return r;
}
async function denied(promise) {
  const r = await promise;
  assert(r.status >= 400 && r.status < 500 && r.status !== 429, r.path + " expected denial, got " + r.status);
  assert(!r.data.user && !r.data.code && !r.data.recoveryCode);
  assert(!r.cookie || r.cookie === "__Host-atlas=", "denied requests must not sign anyone in");
}
async function signedIn(promise) {
  const r = await ok(promise);
  assert(r.data.user?.id && r.cookie?.startsWith("__Host-atlas="));
  return r;
}
const register = (email, inviteCode, secret = password) => send("/api/auth/register", "", {email, name: "Fixture", password: secret, inviteCode, remember: true});
const login = (email, secret = password) => send("/api/auth/login", "", {email, password: secret});
const recover = (email, recoveryCode) => send("/api/auth/recover", "", {email, password: replacement, recoveryCode});
async function blocked(cookie) {
  const me = await send("/api/auth/me", cookie);
  if (me.ok) assert(!me.data.user); else await denied(me);
  await denied(send(sessions, cookie));
  await denied(send("/api/library", cookie));
}

try {
  // Only the two pre-existing users are provisioned through the test fixture.
  await denied(register("public@example.test"));
  env.TEST_OPEN_SIGNUP = true;
  const owner = await signedIn(register("owner@example.test"));
  const legacy = await signedIn(register("older@example.test"));
  env.TEST_OPEN_SIGNUP = false;
  const now = Date.now();
  sql.prepare("INSERT INTO atlas_access(id,email,user_id,is_owner,issued_at,accepted_at) VALUES('owner',?,?,1,?,?)")
    .run(owner.data.user.email, owner.data.user.id, now, now);
  const admin = owner.cookie;
  const manage = (action, id) => send(invites, admin, {action, id});
  const list = async () => (await ok(send(invites, admin))).data.invitations;
  const create = {action: "create"};
  async function entry(id, status, email = null) {
    const row = (await list()).find(i => i.id === id);
    assert(row, "invitation missing");
    assert.equal(row.status, status);
    assert.equal(row.email, email, "only accepted invitations should have an email");
    assert(!("code" in row || "invite_hash" in row || "inviteHash" in row));
  }
  async function issue() {
    const started = Date.now();
    const {id, code, expiresAt} = (await ok(send(invites, admin, create))).data;
    assert(id && typeof code === "string" && code.length > 0);
    const expiry = typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt);
    assert(Math.abs(expiry - started - 7 * 86400000) < 60000, "invitation must expire in seven days");
    await entry(id, "pending");
    const stored = sql.prepare("SELECT * FROM atlas_access WHERE id=?").get(id);
    assert.equal(stored.email, null);
    assert.equal(stored.user_id, null);
    assert(stored.invite_hash && !JSON.stringify(stored).includes(code), "only an invitation hash may be stored");
    assert(!JSON.stringify(await list()).includes(code), "plaintext code may only be issued once");
    return {id, code};
  }

  assert.equal((await ok(send(sessions, admin))).data.canInvite, true);
  await denied(send(invites));
  await denied(send(invites, "", create));
  await denied(send(invites, admin, create, {origin: "https://other.test"}));
  await blocked(legacy.cookie);
  await denied(send(invites, legacy.cookie, create));
  await denied(login(legacy.data.user.email));
  assert(legacy.data.recoveryCode);
  await denied(recover(legacy.data.user.email, legacy.data.recoveryCode));
  for (const action of ["pause", "revoke"]) await denied(manage(action, "owner"));
  assert.equal((await ok(send(sessions, admin))).data.canInvite, true);

  const retired = "retired@example.test";
  const revoked = await issue();
  await ok(manage("revoke", revoked.id));
  await entry(revoked.id, "revoked");
  await denied(register(retired, revoked.code));
  const expired = "expired@example.test";
  const old = await issue();
  const clock = Date.now;
  try {
    Date.now = () => clock() + 8 * 86400000;
    await entry(old.id, "expired");
    assert(!(await list()).some(i => i.id === revoked.id), "old revocations hidden even before the next scheduled run");
    await denied(register(expired, old.code));
  } finally { Date.now = clock; }
  assert.equal(sql.prepare("SELECT count(*) AS n FROM atlas_users").get().n, 2);

  const {code, id} = await issue();
  const candidates = ["first@example.test", "second@example.test"];
  await denied(register(candidates[0]));
  await denied(register(candidates[0], "invalid-invitation"));
  await denied(register(legacy.data.user.email, code));
  await denied(register(owner.data.user.email, code));
  await denied(register(candidates[0], code, "short"));
  await entry(id, "pending");
  assert.equal(sql.prepare("SELECT count(*) AS n FROM atlas_users").get().n, 2);

  // Two distinct emails compete for one unbound code. An email uniqueness error alone cannot pass this check.
  const attempts = await Promise.all(candidates.map(email => register(email, code)));
  assert.equal(attempts.filter(a => a.ok).length, 1, "exactly one registration must win");
  const winner = attempts.findIndex(a => a.ok);
  const email = candidates[winner], loser = candidates[1 - winner];
  const member = await signedIn(attempts[winner]);
  assert.equal(member.data.user.email, email);
  await denied(attempts[1 - winner]);
  await denied(register(loser, code));
  await denied(register("replay@example.test", code));
  await entry(id, "active", email);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM atlas_users").get().n, 3);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM atlas_users WHERE email=?").get(loser).n, 0);
  const accepted = sql.prepare("SELECT * FROM atlas_access WHERE id=?").get(id);
  assert.equal(accepted.user_id, member.data.user.id);
  assert.equal(accepted.email, email);
  await blocked(legacy.cookie);
  assert.equal((await ok(send(sessions, member.cookie))).data.canInvite, false);
  await denied(send(invites, member.cookie));
  await denied(send(invites, member.cookie, create));
  await denied(send(invites, member.cookie, {action: "pause", id: "owner"}));
  const device = await signedIn(login(email));
  assert.equal(device.data.user.id, member.data.user.id);
  assert(member.data.recoveryCode);

  // The losing address can still register with a fresh code, and receives a separate account.
  const next = await issue();
  const other = await signedIn(register(loser, next.code));
  await entry(next.id, "active", loser);
  assert.notEqual(other.data.user.id, member.data.user.id);
  const privateProject = "Invitation fixture collection";
  await ok(send("/api/projects", member.cookie, {name: privateProject}));
  const hasProject = async cookie => (await ok(send("/api/library", cookie))).data.projects.some(p => p.name === privateProject);
  assert(await hasProject(device.cookie));
  assert(!await hasProject(other.cookie));
  assert(!await hasProject(admin));
  await denied(send(invites, other.cookie, {action: "pause", id}));
  await ok(manage("pause", id));
  await entry(id, "paused", email);

  const cutoff = Date.now() - 7 * 86400000;
  const pending = await issue();
  sql.prepare("UPDATE atlas_access SET revoked_at=? WHERE id=?").run(cutoff - 1, id);
  sql.prepare("UPDATE atlas_access SET revoked_at=?,target_email=? WHERE id=?").run(cutoff, "unused@example.test", revoked.id);
  sql.prepare("UPDATE atlas_access SET expires_at=? WHERE id=?").run(cutoff - 1, old.id);
  const ids = () => sql.prepare("SELECT id FROM atlas_access ORDER BY id").all().map(r => r.id);
  const before = ids();
  for (const key of [revoked.id, id, old.id, pending.id, next.id]) assert(before.includes(key));
  const tick = scheduledTime => cloudflare.scheduled({scheduledTime}, {DB});
  await tick(cutoff + 7 * 86400000 - 1);
  assert.deepEqual(ids(), before);
  await tick(cutoff + 7 * 86400000);
  await tick(cutoff + 7 * 86400000);
  assert.deepEqual(ids(), before.filter(key => key !== revoked.id));
  await entry(id, "paused", email);
  await entry(old.id, "expired");
  await entry(pending.id, "pending");
  await denied(register(retired, revoked.code));
  console.log("PASS: seven-day revoked invitation cleanup, repeat execution, paused member and other record preservation.");
  await blocked(member.cookie);
  await blocked(device.cookie);
  assert.equal((await ok(send("/api/auth/me", other.cookie))).data.user.id, other.data.user.id);
  await denied(login(email));
  await denied(recover(email, member.data.recoveryCode));
  await denied(send(invites, member.cookie, {action: "resume", id}));
  await ok(manage("resume", id));
  await entry(id, "active", email);
  await blocked(member.cookie);
  await blocked(device.cookie);
  const fresh = await signedIn(login(email));
  const recovered = await signedIn(recover(email, member.data.recoveryCode));
  await blocked(fresh.cookie);
  assert.equal(recovered.data.user.id, member.data.user.id);
  assert.equal((await ok(send(sessions, recovered.cookie))).data.canInvite, false);
  await denied(login(email));
  await signedIn(login(email, replacement));
  assert.equal((await ok(send(sessions, admin))).data.canInvite, true);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM atlas_access WHERE is_owner=1").get().n, 1);
  console.log("PASS: owner-only unbound codes, invalid and duplicate signup, expiry, revocation, two-email race, replay, account isolation, suspension and recovery.");
} finally {
  sql.close();
}
