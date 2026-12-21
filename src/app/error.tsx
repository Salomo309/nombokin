"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="font-serif text-2xl font-bold">Terjadi kesalahan</h1>
      <p className="text-sm text-muted-foreground">Coba muat ulang. Jika tetap terjadi, hubungi pengelola.</p>
      <Button onClick={() => retry()}>Coba lagi</Button>
    </div>
  );
}
