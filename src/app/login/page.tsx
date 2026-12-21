"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Mail, AlertCircle, CheckCircle2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/shared/Logo";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { safeRedirectPath } from "@/lib/redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Hanya path internal yang boleh jadi tujuan (anti open-redirect).
  const redirect = safeRedirectPath(searchParams.get("redirect"));
  const verified = searchParams.get("verified");
  const oauthError = searchParams.get("error");
  const suspended = searchParams.get("suspended");
  const invited = searchParams.get("invited");
  const reset = searchParams.get("reset");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!email || !password) {
      setError("Email and password are required");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        router.push(redirect);
        router.refresh();
      } else if (res.status === 403) {
        router.push("/suspended");
        router.refresh();
      } else {
        const data = await res.json();
        setError(data.error || "Login failed. Check your email & password.");
      }
    } catch (err) {
      console.error(err);
      setError("Server connection error.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-md space-y-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <Link href="/">
            <Logo iconClassName="h-10 w-10" textClassName="text-2xl" />
          </Link>
          <p className="text-xs text-muted-foreground">
            Bikin invoice 1 menit, klien langsung bayar lewat QRIS.
          </p>
        </div>

        <Card className="border border-border shadow-xs">
          <CardHeader className="space-y-1">
            <CardTitle className="text-xl">Masuk ke Akun</CardTitle>
            <CardDescription className="text-xs">
              Masukkan email dan password akun Nombokin Anda.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {verified === "1" && (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-200/50 p-3.5 text-xs text-green-700">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                <span>Email Anda berhasil diverifikasi. Silakan masuk.</span>
              </div>
            )}
            {verified && verified !== "1" && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200/50 p-3.5 text-xs text-red-700">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {verified === "invalid" || verified === "expired"
                    ? "Link verifikasi tidak valid atau sudah kedaluwarsa. Minta kirim ulang setelah masuk."
                    : "Verifikasi email gagal. Coba lagi nanti."}
                </span>
              </div>
            )}
            {oauthError && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200/50 p-3.5 text-xs text-red-700">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {oauthError === "google_not_configured"
                    ? "Login dengan Google belum diaktifkan. Silakan gunakan email & password."
                    : "Login dengan Google gagal. Coba lagi atau gunakan email & password."}
                </span>
              </div>
            )}
            {(invited === "1" || reset === "1") && (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-200/50 p-3.5 text-xs text-green-700">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {invited === "1"
                    ? "Akun anggota berhasil dibuat. Silakan masuk."
                    : "Password berhasil diubah. Silakan masuk."}
                </span>
              </div>
            )}
            {suspended === "1" && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200/50 p-3.5 text-xs text-red-700">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                <span>
                  Sesi Anda berakhir karena akun dibekukan. Hubungi pemilik workspace untuk mengaktifkan kembali.
                </span>
              </div>
            )}
            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200/50 p-3.5 text-xs text-red-700">
                <AlertCircle className="h-4.5 w-4.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <GoogleButton />

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[11px] font-medium text-muted-foreground uppercase">
                atau masuk dengan email
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase">
                  Alamat Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4.5 w-4.5 text-muted-foreground" />
                  <Input
                    type="email"
                    placeholder="Contoh: raka@studioraka.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-muted-foreground uppercase">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-3 h-4.5 w-4.5 text-muted-foreground" />
                  <Input
                    type="password"
                    placeholder="Password Anda"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
              </div>

              <p className="text-right text-xs">
                <Link href="/forgot-password" className="font-semibold text-primary hover:underline">
                  Lupa password?
                </Link>
              </p>

              <Button type="submit" disabled={loading} className="w-full shadow-xs">
                {loading ? "Memproses..." : "Masuk ke Dasbor"}
              </Button>
            </form>
          </CardContent>
          <CardFooter className="flex flex-col space-y-3 text-xs text-center border-t border-border/40 pt-4">
            <p className="text-muted-foreground">
              Belum punya akun?{" "}
              <Link href="/register" className="font-semibold text-primary hover:underline">
                Daftar Gratis
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Memuat...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
