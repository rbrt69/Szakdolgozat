import { NextResponse } from "next/server";
import { getCurrentUser, sanitizeUser } from "../../../../lib/auth";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return NextResponse.json({ user: user ? sanitizeUser(user) : null });
  } catch (error) {
    /* Az API mindig JSON-t válaszol, akkor is, ha az adatbázis-kapcsolat hibás.
     * Így a böngésző nem technikai „Unexpected end of JSON” hibaképernyőt mutat,
     * hanem az alkalmazás érthetően jelezheti a kapcsolat problémáját. */
    console.error("Munkamenet-lekérési hiba:", error);
    /* A kód nem érzékeny adat, de segít célzottan javítani a kapcsolatot: például
       ELOGIN jelszóproblémát, ETIMEOUT hálózati hibát, EINSTLOOKUP pedig SQL Express
       példánynév/SQL Server Browser hibát jelez. */
    const code = String(error.code || error.number || "ISMERETLEN");
    return NextResponse.json(
      { user: null, message: `Az adatbázis-kapcsolat nem érhető el. Hibakód: ${code}.` },
      { status: 503 },
    );
  }
}
