import { NextRequest, NextResponse } from "next/server";
import { getAuthFromRequest } from "@/lib/auth";
import { errorResponse } from "@/lib/errors";
import { getDashboardStats } from "@/server/services/reportService";

export async function GET(request: NextRequest) {
  const auth = await getAuthFromRequest(request);
  if (!auth) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  try {
    return NextResponse.json(await getDashboardStats(auth.tenantId));
  } catch (err) {
    return errorResponse(err, "[Dashboard/GET]", "Failed to load dashboard");
  }
}
