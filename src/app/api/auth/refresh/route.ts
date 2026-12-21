import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth";
import { rotateSession } from "@/server/services/sessionService";

export async function POST(request: NextRequest) {
  try {
    const response = NextResponse.json({ ok: true });
    const result = await rotateSession(request, response);
    if (result === "ok") return response;

    const failure = NextResponse.json(
      {
        error:
          result === "suspended"
            ? "Your account is suspended because this workspace is no longer on the BUSINESS plan."
            : "Invalid session",
      },
      { status: result === "suspended" ? 403 : 401 }
    );
    // Cookie dibersihkan agar halaman login tidak melempar balik ke dashboard.
    await clearAuthCookies(failure);
    return failure;
  } catch (err) {
    console.error("[Auth/Refresh]", err);
    return NextResponse.json({ error: "Failed to refresh session" }, { status: 500 });
  }
}
