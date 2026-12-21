import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { teamAcceptSchema } from "@/lib/validators";
import { checkRateLimit } from "@/lib/rateLimit";
import { errorResponse } from "@/lib/errors";
import { acceptInvite } from "@/server/services/teamService";

// POST /api/team/accept — publik: tukar token undangan jadi akun anggota
export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, { key: "team-accept", limit: 10, windowSeconds: 60 });
  if (limited) return limited;

  try {
    const parsed = teamAcceptSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid data", details: parsed.error.flatten() }, { status: 400 });
    }
    const { password, ...input } = parsed.data;
    const user = await acceptInvite({ ...input, passwordHash: await bcrypt.hash(password, 12) });

    return NextResponse.json(
      { user: { id: user.id, name: user.name, email: user.email, role: user.role } },
      { status: 201 }
    );
  } catch (err) {
    return errorResponse(err, "[TeamAccept/POST]", "Failed to accept invite");
  }
}
