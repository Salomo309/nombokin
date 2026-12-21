"use client";

import { useState } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setMessage(
        res.ok
          ? "Jika email terdaftar, link reset sudah kami kirim. Cek kotak masuk Anda."
          : (await res.json()).error || "Gagal mengirim permintaan."
      );
    } catch {
      setMessage("Gagal terhubung ke server.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthCard title="Lupa password">
      <form onSubmit={submit} className="space-y-4">
        <Input type="email" placeholder="Email akun Anda" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {message && <p className="text-xs text-muted-foreground">{message}</p>}
        <Button type="submit" disabled={sending} className="w-full">
          {sending ? "Mengirim..." : "Kirim link reset"}
        </Button>
      </form>
    </AuthCard>
  );
}
