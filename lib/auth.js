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
  // A jelszót sóval együtt hasheljük; az eredeti jelszót soha nem mentjük adatbázisba.
  const salt = randomBytes(16).toString("hex");
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  // A timingSafeEqual csökkenti az időzítéses támadás kockázatát jelszó-összehasonlításkor.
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
  // Csak a felülethez szükséges, nem érzékeny adatokat adjuk vissza a böngészőnek.
  return { id: user.id, username: user.username, fullName: user.fullName, email: user.email, role: user.role, avatarUrl: user.avatarUrl };
}

export function ensureAuthSchema() {
  /* A projekt indulásakor ez a függvény gondoskodik a belépéshez szükséges mezőkről és táblákról.
   * Emiatt a már létező adatbázist nem kell kézzel átépíteni: hiányzó oszlopokat és táblákat
   * csak egyszer hoz létre, majd az eredményt egy Promise-ban megjegyzi. */
  if (!authSchemaReady) {
    authSchemaReady = (async () => {
      /* SQL Servernél az összes táblát az IT-adminisztrátor a schema.mssql.sql
       * szkripttel hozza létre telepítéskor. Ez biztonságosabb, mint hogy a webalkalmazás
       * futás közben kapjon táblaszerkesztési jogosultságot. */
      if (isSqlServer) return;
      // A meglévő users táblát bővítjük, ezért egy régi adatbázis is használható marad.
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
  /* A belépés után nem a felhasználó jelszavát tároljuk a böngészőben, hanem egy véletlenszerű
   * munkamenet-azonosítót. Az adatbázisban ennek csak a hash-e szerepel, és 8 óra után lejár. */
  await ensureAuthSchema();
  const token = randomBytes(32).toString("hex");
  await pool.execute("DELETE FROM user_sessions WHERE expires_at <= CURRENT_TIMESTAMP");
  /* A lejáratot az adatbázis saját órája számolja. Korábban a Node.js által átadott
   * Date érték és az SQL Server időzónája eltérhetett, ezért egy frissen létrehozott
   * belépési kód is lejártnak látszott. */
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
    // A belső, átmeneti HTTP-s bemutatón a böngésző csak így tudja eltárolni a sütit.
    // HTTPS-es éles címnél a változó hiányzik vagy true, ezért a süti ismét kizárólag biztonságos kapcsolaton megy.
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
    path: "/",
    maxAge: SESSION_LIFETIME_SECONDS,
  });
}

export async function getCurrentUser() {
  /* A HTTP-only süti alapján megkeressük az aktív munkamenetet, majd a hozzá tartozó felhasználót.
   * Ha a süti hiányzik vagy a munkamenet lejárt, null értéket adunk vissza. */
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
