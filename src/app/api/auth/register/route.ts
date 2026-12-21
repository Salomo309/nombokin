import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { startSession } from "@/lib/auth";
import { findUserByEmail, issueEmailVerification } from "@/server/services/authService";
import { registerSchema } from "@/lib/validators";
import { slugify } from "@/lib/utils";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(request: NextRequest) {
  const limited = await checkRateLimit(request, {
    key: "register",
    limit: 5,
    windowSeconds: 60,
  });
  if (limited) return limited;

  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, email, password, tenantName } = parsed.data;

    // Check if email already exists
    const existing = await findUserByEmail(email);
    if (existing) {
      return NextResponse.json(
        { error: "Email is already registered" },
        { status: 409 }
      );
    }

    // Generate unique slug
    let slug = slugify(tenantName) || "business";
    const existingSlug = await prisma.tenant.findUnique({ where: { slug } });
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Create tenant + user + subscription in transaction
    const { user, tenant } = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: tenantName, slug },
      });

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email,
          name,
          passwordHash,
          role: "OWNER",
        },
      });

      await tx.subscription.create({
        data: { tenantId: tenant.id, tier: "FREE", status: "ACTIVE" },
      });

      return { user, tenant };
    });

    // Kegagalan kirim email tidak membatalkan pendaftaran.
    await issueEmailVerification(user);

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: false,
        },
        tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug },
      },
      { status: 201 }
    );

    await startSession(response, user);
    return response;
  } catch (err) {
    console.error("[Auth/Register]", err);
    return NextResponse.json(
      { error: "Something went wrong, please try again" },
      { status: 500 }
    );
  }
}
