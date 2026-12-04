// Single-admin auth: email + strong password from env, stateless HMAC-signed tokens.
import "./env.js";
import crypto from "node:crypto";

const DEFAULT_EMAIL = "admin@dubaistartupsdaily.ae";
const DEFAULT_PASSWORD = "dsd-admin";

export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || DEFAULT_EMAIL).trim().toLowerCase();
export const PASSWORD = process.env.ADMIN_PASSWORD || DEFAULT_PASSWORD;
export const usingDefaultPassword = !process.env.ADMIN_PASSWORD || PASSWORD === DEFAULT_PASSWORD;

export const isStrongPassword = (pw) =>
  typeof pw === "string" &&
  pw.length >= 12 &&
  /[a-z]/.test(pw) &&
  /[A-Z]/.test(pw) &&
  /\d/.test(pw) &&
  /[^A-Za-z0-9]/.test(pw);

export const usingWeakPassword = !isStrongPassword(PASSWORD);

const SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash("sha256").update(`dsd:${ADMIN_EMAIL}:${PASSWORD}`).digest("hex");
const TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (data) => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");

// Hash both operands before timingSafeEqual so input length is never leaked via timing.
const safeEqual = (a, b) => {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

export function checkCredentials(email, pw) {
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const passwordStr = typeof pw === "string" ? pw : "";
  const emailOk = safeEqual(normalizedEmail, ADMIN_EMAIL);
  const passOk = safeEqual(passwordStr, PASSWORD);
  return emailOk && passOk && normalizedEmail.length > 0 && passwordStr.length > 0;
}

export function issueToken(email = ADMIN_EMAIL) {
  const payload = b64(
    JSON.stringify({
      sub: email,
      exp: Date.now() + TTL_MS,
      jti: crypto.randomBytes(8).toString("hex"),
    })
  );
  return `${payload}.${sign(payload)}`;
}

export function getSession(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data.exp !== "number" || data.exp <= Date.now()) return null;
    if (typeof data.sub !== "string" || !safeEqual(data.sub, ADMIN_EMAIL)) return null;
    return { email: data.sub };
  } catch {
    return null;
  }
}

export function verifyToken(token) {
  return Boolean(getSession(token));
}

export function requireAuth(req, res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!verifyToken(token)) return res.status(401).json({ error: "Your session has expired. Sign in again." });
  next();
}

// Brute-force brake: 5 failed attempts per IP per 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const attempts = new Map();

export function loginLimiter(req, res, next) {
  const now = Date.now();
  if (attempts.size > 1000) {
    for (const [k, v] of attempts) {
      if (now > v.reset) attempts.delete(k);
    }
  }
  const key = req.ip;
  const entry = attempts.get(key) || { n: 0, reset: now + WINDOW_MS };
  if (now > entry.reset) {
    entry.n = 0;
    entry.reset = now + WINDOW_MS;
  }
  if (entry.n >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.reset - now) / 1000));
    res.set("Retry-After", String(retryAfterSec));
    return res.status(429).json({ error: "Too many failed sign-in attempts. Try again in a few minutes." });
  }
  req.recordFailure = () => attempts.set(key, { ...entry, n: entry.n + 1 });
  req.clearFailures = () => attempts.delete(key);
  next();
}
