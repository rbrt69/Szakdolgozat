import { NextResponse } from "next/server";
import { getCurrentUser, sanitizeUser } from "../../../../lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user: user ? sanitizeUser(user) : null });
  } catch (error) {
    console.error("Munkamenet-lekérési hiba:", error);
    const code = String(error.code || error.number || "ISMERETLEN");
    return NextResponse.json(
      { user: null, message: `Az adatbázis-kapcsolat nem érhető el. Hibakód: ${code}.` },
      { status: 503 },
    );
  }
}
