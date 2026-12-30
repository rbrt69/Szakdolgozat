import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import pool, { isSqlServer } from "./db";

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = "inventory_session";
const SESSION_LIFETIME_SECONDS = 60 * 60 * 8;
let authSchemaReady;

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || "").split(":");
  if (!salt || !key) return false;
  const derivedKey = await scrypt(password, salt, 64);
  return timingSafeEqual(Buffer.from(key, "hex"), derivedKey);
}

export function validatePassword(password) {
  if (String(password || "").length < 8) return "A jelszónak legalább 8 karakterből kell állnia.";
  return "";
}

export function sanitizeUser(user) {
  return { id: user.id, username: user.username, fullName: user.fullName, email: user.email, role: user.role, avatarUrl: user.avatarUrl };
}

export function ensureAuthSchema() {
  if (!authSchemaReady) {
    authSchemaReady = (async () => {
      if (isSqlServer) return;
      const requiredColumns = [
        ["email", "VARCHAR(150) NULL UNIQUE"],
        ["full_name", "VARCHAR(100) NULL"],
        ["avatar_url", "VARCHAR(500) NULL"],
        ["is_active", "TINYINT(1) NOT NULL DEFAULT 1"],
      ];
      for (const [column, definition] of requiredColumns) {
        const [columns] = await pool.execute(`SHOW COLUMNS FROM users LIKE '${column}'`);
        if (columns.length === 0) await pool.execute(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
      }

      await pool.execute(`
        CREATE TABLE IF NOT EXISTS user_sessions (
          id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
          user_id INT UNSIGNED NOT NULL,
          token_hash CHAR(64) NOT NULL UNIQUE,
          expires_at DATETIME NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `);
    })();
  }
  return authSchemaReady;
}

export async function hasUsers() {
  await ensureAuthSchema();
  const [rows] = await pool.execute("SELECT COUNT(*) AS count FROM users");
  return rows[0].count > 0;
}

export async function createSession(userId) {
  await ensureAuthSchema();
  const token = randomBytes(32).toString("hex");
  await pool.execute("DELETE FROM user_sessions WHERE expires_at <= CURRENT_TIMESTAMP");
  await pool.execute(
    isSqlServer
      ? "INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATEADD(SECOND, ?, CURRENT_TIMESTAMP))"
      : "INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? SECOND))",
    [userId, hashToken(token), SESSION_LIFETIME_SECONDS],
  );
  return token;
}

export function setSessionCookie(response, token) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: SESSION_LIFETIME_SECONDS,
  });
}

export async function getCurrentUser() {
  await ensureAuthSchema();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [rows] = await pool.execute(
    `SELECT users.id, users.username, users.email, users.full_name AS fullName,
            users.role, users.avatar_url AS avatarUrl
     FROM user_sessions INNER JOIN users ON users.id = user_sessions.user_id
     WHERE user_sessions.token_hash = ? AND user_sessions.expires_at > CURRENT_TIMESTAMP AND users.is_active = 1`,
    [hashToken(token)],
  );
  return rows[0] || null;
}

export async function clearCurrentSession(response) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await pool.execute("DELETE FROM user_sessions WHERE token_hash = ?", [hashToken(token)]);
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}
