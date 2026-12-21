import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth";
import { verifyRefreshToken, REFRESH_COOKIE } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  // Pakai refresh token: access token bisa saja sudah kedaluwarsa.
  const token = request.cookies.get(REFRESH_COOKIE)?.value;
  const user = token ? await verifyRefreshToken(token) : null;
  if (user) {
    await prisma.user.updateMany({
      where: { id: user.userId, refreshToken: token },
      data: { refreshToken: null },
    }).catch(() => {});
  }

  const response = NextResponse.json({ message: "Signed out successfully" });
  await clearAuthCookies(response);
  return response;
}
