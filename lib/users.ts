import crypto from "node:crypto";
import { db } from "./db";

export type Role = "admin" | "member";
export type AppUser = { id: number; name: string; email: string; role: Role; slackId: string | null };
type UserRow = {
  id: number;
  name: string;
  email: string;
  password_hash: string | null;
  role: Role;
  slack_id: string | null;
  active: boolean;
  session_version: number;
  invite_token_hash: string | null;
  invite_expires: Date | null;
  failed_logins: number;
  locked_until: Date | null;
  last_login: Date | null;
  created_at: Date;
};

export class AuthError extends Error {}

const USERS_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                SERIAL PRIMARY KEY,
  name              TEXT NOT NULL,
  email             TEXT NOT NULL UNIQUE,
  password_hash     TEXT,
  role              TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  slack_id          TEXT,
  active            BOOLEAN NOT NULL DEFAULT true,
  session_version   INTEGER NOT NULL DEFAULT 1,
  invite_token_hash TEXT,
  invite_expires    TIMESTAMPTZ,
  failed_logins     INTEGER NOT NULL DEFAULT 0,
  locked_until      TIMESTAMPTZ,
  last_login        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);`;

let ready: Promise<void> | null = null;
async function sqlUsers() {
  const sql = await db();
  if (!ready) {
    ready = (async () => {
      await sql.unsafe(USERS_SCHEMA);
      await bootstrapAdmin(sql);
    })();
    ready.catch(() => (ready = null));
  }
  await ready;
  return sql;
}

// ---------- passwords (scrypt, per-user salt) ----------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}
export function verifyPassword(pw: string, stored: string | null): boolean {
  if (!stored) return false;
  const [kind, saltB64, hashB64] = stored.split("$");
  if (kind !== "scrypt") return false;
  const expected = Buffer.from(hashB64, "base64");
  const got = crypto.scryptSync(pw, Buffer.from(saltB64, "base64"), expected.length, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return crypto.timingSafeEqual(expected, got);
}
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString("hex"));

export function checkPasswordRules(pw: string) {
  if (typeof pw !== "string" || pw.length < 8) throw new AuthError("Use at least 8 characters for your password.");
  if (pw.length > 200) throw new AuthError("That password is too long.");
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw new AuthError("Use letters and at least one number.");
}

const normEmail = (e: string) => String(e ?? "").trim().toLowerCase();
const toUser = (r: UserRow): AppUser => ({ id: r.id, name: r.name, email: r.email, role: r.role, slackId: r.slack_id });

/** First admin comes from ADMIN_EMAIL + ADMIN_PASSWORD (only if no admin exists yet). */
async function bootstrapAdmin(sql: Awaited<ReturnType<typeof db>>) {
  const email = normEmail(process.env.ADMIN_EMAIL ?? "");
  const pw = (process.env.ADMIN_PASSWORD ?? "").trim();
  if (!email || !pw) return;
  // Until the admin has signed in once, ADMIN_PASSWORD stays the source of truth: changing it in
  // Vercel and redeploying resets the password (and clears any lockout). After the first sign-in,
  // the password is only changed from inside the app.
  const [existing] = await sql<UserRow[]>`SELECT * FROM users WHERE email = ${email}`;
  if (existing && existing.role === "admin" && !existing.last_login) {
    const hash = verifyPassword(pw, existing.password_hash) ? existing.password_hash : hashPassword(pw);
    await sql`UPDATE users SET password_hash = ${hash}, failed_logins = 0, locked_until = NULL, active = true WHERE id = ${existing.id}`;
    return;
  }
  if (!existing) {
    // ADMIN_EMAIL was corrected before anyone signed in as admin: move that unused admin account to the new email
    const [unused] = await sql<UserRow[]>`SELECT * FROM users WHERE role = 'admin' AND last_login IS NULL ORDER BY id LIMIT 1`;
    if (unused) {
      await sql`UPDATE users SET email = ${email}, password_hash = ${hashPassword(pw)}, failed_logins = 0, locked_until = NULL, active = true WHERE id = ${unused.id}`;
      return;
    }
  }
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM users WHERE role = 'admin'`;
  if (n > 0) return;
  const name = (process.env.ADMIN_NAME || email.split("@")[0]).replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  await sql`
    INSERT INTO users (name, email, password_hash, role) VALUES (${name}, ${email}, ${hashPassword(pw)}, 'admin')
    ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = COALESCE(users.password_hash, EXCLUDED.password_hash), active = true`;
}

// ---------- sign in ----------
export async function login(emailRaw: string, pw: string): Promise<{ user: AppUser; sv: number }> {
  const sql = await sqlUsers();
  const email = normEmail(emailRaw);
  const [u] = await sql<UserRow[]>`SELECT * FROM users WHERE email = ${email}`;
  if (!u || !u.active || !u.password_hash) {
    verifyPassword(pw, DUMMY_HASH); // same timing whether or not the account exists
    throw new AuthError("Email or password is incorrect.");
  }
  if (u.locked_until && u.locked_until > new Date()) {
    const mins = Math.ceil((u.locked_until.getTime() - Date.now()) / 60000);
    throw new AuthError(`Too many wrong attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}, or ask an admin to reset your password.`);
  }
  if (!verifyPassword(pw, u.password_hash)) {
    const fails = u.failed_logins + 1;
    const lock = fails >= 5;
    await sql`UPDATE users SET failed_logins = ${lock ? 0 : fails}, locked_until = ${lock ? new Date(Date.now() + 15 * 60000) : null} WHERE id = ${u.id}`;
    throw new AuthError(lock ? "Too many wrong attempts. Your account is locked for 15 minutes." : "Email or password is incorrect.");
  }
  await sql`UPDATE users SET failed_logins = 0, locked_until = NULL, last_login = now() WHERE id = ${u.id}`;
  return { user: toUser(u), sv: u.session_version };
}

/** Look up the signed-in user on every request, so deactivation / password resets take effect immediately. */
export async function userForSession(id: number, sv: number | undefined): Promise<AppUser | null> {
  if (!Number.isInteger(id)) return null;
  const sql = await sqlUsers();
  const [u] = await sql<UserRow[]>`SELECT * FROM users WHERE id = ${id}`;
  if (!u || !u.active || (sv !== undefined && u.session_version !== sv)) return null;
  return toUser(u);
}

// ---------- invites ----------
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

async function newInvite(sql: Awaited<ReturnType<typeof db>>, userId: number) {
  const token = crypto.randomBytes(24).toString("base64url");
  await sql`UPDATE users SET invite_token_hash = ${sha(token)}, invite_expires = now() + interval '7 days' WHERE id = ${userId}`;
  return token;
}

export async function inviteInfo(token: string): Promise<{ name: string; email: string } | null> {
  const sql = await sqlUsers();
  const [u] = await sql<UserRow[]>`SELECT * FROM users WHERE invite_token_hash = ${sha(String(token))} AND invite_expires > now() AND active`;
  return u ? { name: u.name, email: u.email } : null;
}

export async function acceptInvite(token: string, pw: string): Promise<{ user: AppUser; sv: number }> {
  checkPasswordRules(pw);
  const sql = await sqlUsers();
  const [u] = await sql<UserRow[]>`
    UPDATE users SET password_hash = ${hashPassword(pw)}, invite_token_hash = NULL, invite_expires = NULL,
      failed_logins = 0, locked_until = NULL, session_version = session_version + 1, last_login = now()
    WHERE invite_token_hash = ${sha(String(token))} AND invite_expires > now() AND active
    RETURNING *`;
  if (!u) throw new AuthError("This link has expired or was already used. Ask an admin for a new one.");
  return { user: toUser(u), sv: u.session_version };
}

export async function changePassword(userId: number, current: string, next: string) {
  checkPasswordRules(next);
  const sql = await sqlUsers();
  const [u] = await sql<UserRow[]>`SELECT * FROM users WHERE id = ${userId}`;
  if (!u || !verifyPassword(current, u.password_hash)) throw new AuthError("Your current password isn't right.");
  const [r] = await sql<UserRow[]>`
    UPDATE users SET password_hash = ${hashPassword(next)}, session_version = session_version + 1 WHERE id = ${userId} RETURNING *`;
  return { user: toUser(r), sv: r.session_version };
}

// ---------- admin ----------
export type TeamRow = AppUser & { active: boolean; status: "active" | "invited" | "inactive"; lastLogin: string | null; createdAt: string };

export async function listTeam(): Promise<TeamRow[]> {
  const sql = await sqlUsers();
  const rows = await sql<UserRow[]>`SELECT * FROM users ORDER BY active DESC, role, name`;
  return rows.map((r) => ({
    ...toUser(r),
    active: r.active,
    status: !r.active ? "inactive" : r.password_hash ? "active" : "invited",
    lastLogin: r.last_login ? r.last_login.toISOString() : null,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function addMember(input: { name: string; email: string; role?: Role; slackId?: string | null }) {
  const sql = await sqlUsers();
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  const email = normEmail(input.email);
  if (name.length < 2) throw new AuthError("Please enter the person's name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AuthError("Please enter a valid email address.");
  const domain = (process.env.ALLOWED_EMAIL_DOMAIN ?? "").trim().toLowerCase().replace(/^@/, "");
  if (domain && !email.endsWith(`@${domain}`)) throw new AuthError(`Only @${domain} email addresses can be added.`);
  const [exists] = await sql`SELECT id FROM users WHERE email = ${email}`;
  if (exists) throw new AuthError("Someone with that email is already on the team.");
  const [u] = await sql<UserRow[]>`
    INSERT INTO users (name, email, role, slack_id) VALUES (${name}, ${email}, ${input.role === "admin" ? "admin" : "member"}, ${input.slackId || null})
    RETURNING *`;
  return { user: toUser(u), token: await newInvite(sql, u.id) };
}

export async function updateMember(
  actorId: number,
  id: number,
  patch: { role?: Role; active?: boolean; name?: string; slackId?: string | null; resetLink?: boolean }
) {
  const sql = await sqlUsers();
  const [u] = await sql<UserRow[]>`SELECT * FROM users WHERE id = ${id}`;
  if (!u) throw new AuthError("That person isn't on the team.");
  if (id === actorId && (patch.role === "member" || patch.active === false)) throw new AuthError("You can't remove your own admin access.");
  if ((patch.role === "member" || patch.active === false) && u.role === "admin") {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active AND id <> ${id}`;
    if (n === 0) throw new AuthError("There must always be at least one admin.");
  }
  if (patch.role) await sql`UPDATE users SET role = ${patch.role === "admin" ? "admin" : "member"} WHERE id = ${id}`;
  if (patch.active !== undefined) await sql`UPDATE users SET active = ${!!patch.active}, session_version = session_version + 1 WHERE id = ${id}`;
  if (patch.name !== undefined && patch.name.trim().length >= 2) await sql`UPDATE users SET name = ${patch.name.trim()} WHERE id = ${id}`;
  if (patch.slackId !== undefined) await sql`UPDATE users SET slack_id = ${patch.slackId || null} WHERE id = ${id}`;
  let token: string | null = null;
  if (patch.resetLink) {
    // reset = sign them out everywhere and send a fresh set-password link
    await sql`UPDATE users SET password_hash = NULL, session_version = session_version + 1, failed_logins = 0, locked_until = NULL WHERE id = ${id}`;
    token = await newInvite(sql, id);
  }
  return { token };
}

// ---------- Slack identity ----------
/** Map a Slack user to a tracker account: by saved Slack ID, else by their Slack email (then remember the link). */
export async function userForSlack(slackId: string, email?: string | null): Promise<AppUser | null> {
  const sql = await sqlUsers();
  const [byId] = await sql<UserRow[]>`SELECT * FROM users WHERE slack_id = ${slackId} AND active`;
  if (byId) return toUser(byId);
  if (!email) return null;
  const [byEmail] = await sql<UserRow[]>`SELECT * FROM users WHERE email = ${normEmail(email)} AND active`;
  if (!byEmail) return null;
  await sql`UPDATE users SET slack_id = ${slackId} WHERE id = ${byEmail.id} AND slack_id IS NULL`;
  return { ...toUser(byEmail), slackId };
}
