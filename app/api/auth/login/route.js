import { NextResponse } from "next/server";
import pool from "../../../../lib/db";
import { createSession, ensureAuthSchema, setSessionCookie, verifyPassword } from "../../../../lib/auth";

export async function POST(request) {
  try {
    await ensureAuthSchema();
    const body = await request.json();
    const identity = String(body.identity || "").trim();
    const password = String(body.password || "");
    const [rows] = await pool.execute(
      /* A username és az e-mail is egyedi, ezért itt LIMIT/TOP nélkül is legfeljebb
       * egy felhasználó található. Így a lekérdezés MySQL-ben és SQL Serverben is fut. */
      `SELECT id, username, password_hash, role, email, full_name AS fullName, avatar_url AS avatarUrl
       FROM users WHERE (username = ? OR email = ?) AND is_active = 1`,
      [identity, identity.toLowerCase()],
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ message: "Hibás felhasználónév/e-mail-cím vagy jelszó." }, { status: 401 });
    }
    const token = await createSession(user.id);
    const response = NextResponse.json({ success: true });
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    console.error("Belépési hiba:", error);
    return NextResponse.json({ message: "A belépés most nem elérhető." }, { status: 500 });
  }
}
