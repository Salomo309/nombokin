import { NextResponse } from "next/server";

// Error yang pesannya aman ditampilkan ke pengguna. Error lain disamarkan.
export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
    readonly code?: string
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorResponse(err: unknown, tag: string, fallback: string): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: err.message, ...(err.code ? { code: err.code } : {}) },
      { status: err.status }
    );
  }
  console.error(tag, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
