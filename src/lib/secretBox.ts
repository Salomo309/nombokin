import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Enkripsi at-rest (AES-256-GCM) untuk server key Midtrans milik tenant.
function key(): Buffer {
  const secret = process.env.APP_ENCRYPTION_KEY;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("[secretBox] Missing required environment variable: APP_ENCRYPTION_KEY");
    }
    return createHash("sha256").update("dev-only-insecure-encryption-key").digest();
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}

export function decryptSecret(boxed: string): string {
  const [iv, tag, data] = boxed.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
