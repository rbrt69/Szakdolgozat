import { NextResponse } from "next/server";
import pool from "../../../../lib/db";
import { createSession, ensureAuthSchema, hasUsers, hashPassword, sanitizeUser, setSessionCookie, validatePassword } from "../../../../lib/auth";

export async function GET() {
  try {
    // A kliens ebből tudja, hogy szükség van-e első adminisztrátori fiók létrehozására.
    return NextResponse.json({ setupRequired: !(await hasUsers()) });
  } catch (error) {
    /* A hibakód (például ELOGIN vagy ETIMEOUT) nem tartalmaz jelszót, de segít
       elkülöníteni a hibás belépést a hálózati vagy SQL Express példánynév hibától. */
    console.error("Első adminisztrátor ellenőrzési hiba:", error);
    const code = String(error.code || error.number || "ISMERETLEN");
    return NextResponse.json(
      { message: `Az adatbázis-kapcsolat nem sikerült. Hibakód: ${code}.` },
      { status: 503 },
    );
  }
}

export async function POST(request) {
  try {
    await ensureAuthSchema();
    if (await hasUsers()) return NextResponse.json({ message: "Az első adminisztrátor már létre lett hozva." }, { status: 409 });
    const body = await request.json();
    const username = String(body.username || "").trim();
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const passwordError = validatePassword(body.password);
    if (String(body.password || "") !== String(body.passwordConfirmation || "")) {
      return NextResponse.json({ message: "A két jelszó nem egyezik." }, { status: 400 });
    }
    if (!username || !fullName || !email || passwordError) return NextResponse.json({ message: passwordError || "Minden mező kitöltése kötelező." }, { status: 400 });

    const passwordHash = await hashPassword(body.password);
    const [result] = await pool.execute(
      "INSERT INTO users (username, password_hash, role, email, full_name) VALUES (?, ?, 'admin', ?, ?)",
      [username, passwordHash, email, fullName],
    );
    const token = await createSession(result.insertId);
    const response = NextResponse.json({ user: sanitizeUser({ id: result.insertId, username, fullName, email, role: "admin", avatarUrl: null }) }, { status: 201 });
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY" || error.number === 2601 || error.number === 2627) return NextResponse.json({ message: "Ez a felhasználónév vagy e-mail-cím már foglalt." }, { status: 409 });
    console.error("Adminisztrátor létrehozási hiba:", error);
    return NextResponse.json({ message: "Az adminisztrátori fiók létrehozása sikertelen." }, { status: 500 });
  }
}
