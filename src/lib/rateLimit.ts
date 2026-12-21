import { NextRequest, NextResponse } from "next/server";
import { redisIncrWithExpiry } from "@/server/redis";

interface RateLimitOptions {
  // Unik per endpoint, mis. "login"
  key: string;
  // Maksimal percobaan dalam satu jendela waktu
  limit: number;
  // Panjang jendela dalam detik
  windowSeconds: number;
  // Batasi per objek/tenant alih-alih per IP
  identifier?: string;
}

// Entri TERAKHIR X-Forwarded-For ditambahkan proxy kita; entri awal bisa dipalsukan klien.
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

// Cadangan di memori proses saat Redis mati, supaya limit tidak hilang total.
const memory = new Map<string, { count: number; resetAt: number }>();

function memoryIncr(key: string, windowSeconds: number): number {
  const now = Date.now();
  if (memory.size > 10000) memory.clear();
  const entry = memory.get(key);
  if (!entry || entry.resetAt < now) {
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return 1;
  }
  return ++entry.count;
}

// Kembalikan NextResponse 429 bila limit terlampaui, atau null bila boleh lanjut.
export async function checkRateLimit(
  request: NextRequest,
  options: RateLimitOptions
): Promise<NextResponse | null> {
  const { key, limit, windowSeconds, identifier } = options;
  const bucket = `ratelimit:${key}:${identifier ?? clientIp(request)}`;
  const count = (await redisIncrWithExpiry(bucket, windowSeconds)) ?? memoryIncr(bucket, windowSeconds);

  if (count > limit) {
    return NextResponse.json({ error: "Too many requests, please try again later" }, { status: 429 });
  }
  return null;
}
