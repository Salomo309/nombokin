import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { appUrl } from "@/lib/appUrl";

const OAUTH_STATE_COOKIE = "nombokin_oauth_state";

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "google_not_configured");
    return NextResponse.redirect(loginUrl);
  }

  const redirectUri = `${appUrl(request.nextUrl.origin)}/api/auth/google/callback`;
  const state = randomBytes(24).toString("hex");

  const authorizeUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set(
    "scope",
    "openid email profile"
  );
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("prompt", "select_account");
  authorizeUrl.searchParams.set("access_type", "online");

  const response = NextResponse.redirect(authorizeUrl);
  const secure = (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https");
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/api/auth/google",
  });

  return response;
}
