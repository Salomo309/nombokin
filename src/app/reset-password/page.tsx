"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const token = new URLSearchParams(window.location.search).get("token") ?? "";
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      // Parameter redirect mencegah sesi lama memantulkan ke dashboard.
      if (res.ok) router.push("/login?reset=1&redirect=%2Fdashboard");
      else setError((await res.json()).error || "Gagal mengubah password.");
    } catch {
      setError("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthCard title="Buat password baru">
      <form onSubmit={submit} className="space-y-4">
        <Input type="password" autoComplete="new-password" placeholder="Minimal 8 karakter" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <Button type="submit" disabled={saving} className="w-full">
          {saving ? "Menyimpan..." : "Simpan password"}
        </Button>
      </form>
    </AuthCard>
  );
}
