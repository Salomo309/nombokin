import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/redirect";
import { rotateSession } from "@/server/services/sessionService";

// GET /api/auth/session?redirect=/x — dipakai proxy saat access token habis:
// cookie refresh hanya dikirim ke /api/auth, jadi pembaruan harus lewat sini.
export async function GET(request: NextRequest) {
  const target = safeRedirectPath(request.nextUrl.searchParams.get("redirect"));
  // Location relatif: tetap di host yang sedang dipakai, juga di belakang nginx.
  const redirectTo = (location: string) =>
    new NextResponse(null, { status: 307, headers: { Location: location } });

  const response = redirectTo(target);
  if ((await rotateSession(request, response)) === "ok") return response;

  const failure = redirectTo(`/login?redirect=${encodeURIComponent(target)}`);
  await clearAuthCookies(failure);
  return failure;
}
