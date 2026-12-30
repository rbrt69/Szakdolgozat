import { NextResponse } from "next/server";
import { clearCurrentSession } from "../../../../lib/auth";

export async function POST() {
  const response = NextResponse.json({ message: "Sikeres kilépés." });
  await clearCurrentSession(response);
  return response;
}
