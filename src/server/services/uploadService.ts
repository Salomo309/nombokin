import { randomBytes } from "crypto";
import { writeFile, mkdir, readFile } from "fs/promises";
import { join } from "path";
import { AppError } from "@/lib/errors";

const DEFAULT_MAX_SIZE = 2 * 1024 * 1024; // 2MB

// SVG ditolak (risiko XSS); tipe ditentukan dari isi file, bukan klaim browser.
const TYPES = [
  { mime: "image/jpeg", ext: "jpg", match: (b: Buffer) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { mime: "image/png", ext: "png", match: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) },
  { mime: "image/webp", ext: "webp", match: (b: Buffer) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
];

const uploadDir = () => join(process.cwd(), "public", "uploads");

export function detectImage(buffer: Buffer) {
  return TYPES.find((t) => t.match(buffer)) ?? null;
}

export async function saveUploadedImage(
  file: File | null,
  prefix: "logo" | "qris"
): Promise<{ url: string }> {
  if (!file) throw new AppError("File not found");

  const maxSize = parseInt(process.env.MAX_UPLOAD_SIZE ?? "", 10) || DEFAULT_MAX_SIZE;
  if (file.size > maxSize) {
    throw new AppError(`File is too large. Maximum ${maxSize / (1024 * 1024)}MB`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const type = detectImage(buffer);
  // Logo dicetak ke PDF, yang hanya mendukung PNG dan JPG.
  if (!type || (prefix === "logo" && type.ext === "webp")) {
    throw new AppError(`Unsupported file format. Use ${prefix === "logo" ? "JPG or PNG" : "JPG, PNG, or WEBP"}`);
  }

  await mkdir(uploadDir(), { recursive: true });
  const fileName = `${prefix}-${randomBytes(16).toString("hex")}.${type.ext}`;
  await writeFile(join(uploadDir(), fileName), buffer);
  return { url: `/uploads/${fileName}` };
}

export async function readUpload(url: string): Promise<{ data: Buffer; mime: string } | null> {
  const match = /^\/uploads\/((?:logo|qris)-[a-f0-9]+\.(?:jpg|png|webp))$/.exec(url);
  if (!match) return null;
  try {
    const data = await readFile(join(uploadDir(), match[1]));
    const type = detectImage(data);
    return type ? { data, mime: type.mime } : null;
  } catch {
    return null;
  }
}
