import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isExpired } from "@/lib/subscription";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`[auth] Missing required environment variable: ${name}`);
    }
    return `dev-only-insecure-${name.toLowerCase()}-do-not-use-in-production`;
  }
  return value;
}

const JWT_SECRET = new TextEncoder().encode(requiredEnv("JWT_SECRET"));
const JWT_REFRESH_SECRET = new TextEncoder().encode(requiredEnv("JWT_REFRESH_SECRET"));

const ACCESS_TOKEN_EXPIRY = "60m";
const REFRESH_TOKEN_EXPIRY = "7d";
const ACCESS_COOKIE = "nombokin_access";
const REFRESH_COOKIE = "nombokin_refresh";
const ACCESS_COOKIE_MAX_AGE = 60 * 60; // 1 hour

export interface JWTPayload {
  userId: string;
  tenantId: string;
  email: string;
  role: string;
  sv?: number; // versi sesi: naik saat password diganti/di-reset
}

export async function signAccessToken(payload: JWTPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .sign(JWT_SECRET);
}

export async function signRefreshToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setJti(crypto.randomUUID())
    .setExpirationTime(REFRESH_TOKEN_EXPIRY)
    .sign(JWT_REFRESH_SECRET);
}

// Hanya cek tanda tangan (dipakai proxy). API wajib memakai getAuthFromRequest.
export async function verifyAccessToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as unknown as JWTPayload;
  } catch {
    return null;
  }
}

export async function verifyRefreshToken(token: string): Promise<{ userId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_REFRESH_SECRET);
    return payload as unknown as { userId: string };
  } catch {
    return null;
  }
}

// Anggota dibekukan, atau paket BISNIS tim sudah kedaluwarsa (tanpa menunggu cron).
export function isAccountBlocked(user: {
  status: string;
  role: string;
  tenant: { subscription: { tier: string; currentPeriodEnd: Date | null } | null };
}): boolean {
  if (user.status === "SUSPENDED") return true;
  return user.role === "MEMBER" && isExpired(user.tenant.subscription);
}

export async function setAuthCookies(
  response: NextResponse,
  accessToken: string,
  refreshToken: string
): Promise<void> {
  const secure = (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https");
  response.cookies.set(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: ACCESS_COOKIE_MAX_AGE,
    path: "/",
  });
  response.cookies.set(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60, // 7 days
    path: "/api/auth",
  });
}

export async function clearAuthCookies(response: NextResponse): Promise<void> {
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.set(REFRESH_COOKIE, "", { maxAge: 0, path: "/api/auth" });
}

// Terbitkan sesi baru (login lama di perangkat lain tidak bisa refresh lagi).
export async function startSession(
  response: NextResponse,
  user: { id: string; tenantId: string; email: string; role: string; sessionVersion: number }
): Promise<void> {
  const accessToken = await signAccessToken({
    userId: user.id,
    tenantId: user.tenantId,
    email: user.email,
    role: user.role,
    sv: user.sessionVersion,
  });
  const refreshToken = await signRefreshToken(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { refreshToken } });
  await setAuthCookies(response, accessToken, refreshToken);
}

// Token sah saja tidak cukup: cek pengguna masih ada, aktif, dan versi sesinya sama.
async function resolveSession(token: string | undefined): Promise<JWTPayload | null> {
  if (!token) return null;
  const payload = await verifyAccessToken(token);
  if (!payload) return null;

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      tenantId: true,
      email: true,
      role: true,
      status: true,
      sessionVersion: true,
      tenant: { select: { subscription: { select: { tier: true, currentPeriodEnd: true } } } },
    },
  });
  if (!user || isAccountBlocked(user) || user.sessionVersion !== (payload.sv ?? 0)) return null;

  return { ...payload, tenantId: user.tenantId, email: user.email, role: user.role };
}

export async function getAuthFromRequest(request: NextRequest): Promise<JWTPayload | null> {
  return resolveSession(request.cookies.get(ACCESS_COOKIE)?.value);
}

export async function getAuthFromCookies(): Promise<JWTPayload | null> {
  const cookieStore = await cookies();
  return resolveSession(cookieStore.get(ACCESS_COOKIE)?.value);
}

export { ACCESS_COOKIE, REFRESH_COOKIE };
