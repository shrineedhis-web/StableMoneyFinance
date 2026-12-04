// Signed-cookie sessions using Web Crypto so it works in middleware (edge) and route handlers (node).

export const SESSION_COOKIE = "ft_session";
export type Session = { uid: string; name: string; team: string; exp: number; sv?: number };

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function key() {
  // SESSION_SECRET is optional: if it isn't set, a secret is derived from the (already secret) database URL + team code.
  let secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    const basis = `${process.env.DATABASE_URL ?? ""}|${process.env.TEAM_CODE ?? ""}|finance-tracker-session`;
    if (basis.length < 40) throw new Error("Set SESSION_SECRET (or DATABASE_URL) so sign-ins can be secured");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(basis)));
    return crypto.subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function signSession(s: Omit<Session, "exp">, days = 90): Promise<string> {
  const payload: Session = { ...s, exp: Date.now() + days * 86400000 };
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function readSession(token: string | undefined | null): Promise<Session | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(), fromB64url(sig), enc.encode(body));
    if (!ok) return null;
    const s = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/** Local development only: skip Slack login. Never set this on Vercel. */
export function authDisabled() {
  return process.env.AUTH_DISABLED === "true" && process.env.VERCEL !== "1";
}
export const DEV_SESSION: Session = {
  uid: process.env.DEV_USER_ID || "UDEV",
  name: process.env.DEV_USER_NAME || "Dev User",
  team: "TDEV",
  exp: Infinity,
};
