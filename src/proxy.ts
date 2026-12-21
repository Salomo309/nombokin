import { type NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE, verifyAccessToken } from "@/lib/auth";

async function readUser(request: NextRequest) {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  return token ? verifyAccessToken(token) : null;
}

const PROTECTED_PATHS = [
  "/dashboard",
  "/invoices",
  "/quotations",
  "/customers",
  "/products",
  "/payments",
  "/reports",
  "/settings",
  "/admin",
];

const AUTH_PATHS = ["/login", "/register"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PATHS.some((p) => pathname.startsWith(p));
  const isAuthPage = AUTH_PATHS.some((p) => pathname.startsWith(p));

  if (isProtected) {
    const user = await readUser(request);
    if (!user) {
      // Access token habis: coba perbarui dengan refresh token sebelum minta login.
      const sessionUrl = new URL("/api/auth/session", request.url);
      sessionUrl.searchParams.set("redirect", pathname + request.nextUrl.search);
      return NextResponse.redirect(sessionUrl);
    }

    // Anggota (MEMBER) tidak boleh membuka tab langganan:
    // redirect di sini (mekanisme Proxy terbukti 307 di app ini).
    if (
      user.role === "MEMBER" &&
      pathname === "/settings" &&
      request.nextUrl.searchParams.get("tab") === "langganan"
    ) {
      const profilUrl = new URL("/settings", request.url);
      profilUrl.searchParams.set("tab", "profil");
      return NextResponse.redirect(profilUrl);
    }
  }

  // Sesi yang dicabut masih punya JWT sah: jangan dipantulkan ke dashboard.
  if (isAuthPage && !request.nextUrl.searchParams.has("redirect") && !request.nextUrl.searchParams.has("suspended")) {
    const user = await readUser(request);
    if (user) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api|i/|fonts|images|icons).*)",
  ],
};
