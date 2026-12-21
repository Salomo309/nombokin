import { NextResponse } from "next/server";
import { readUpload } from "@/server/services/uploadService";

// `next start` hanya menyajikan isi public/ yang ada saat build; unggahan baru
// disajikan lewat route ini.
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const upload = await readUpload(`/uploads/${file}`);
  if (!upload) return new NextResponse("Not found", { status: 404 });

  return new NextResponse(new Uint8Array(upload.data), {
    headers: {
      "Content-Type": upload.mime,
      // Nama file acak, isinya tidak pernah berubah.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
