"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface Settings {
  configured: boolean;
  serverKeyHint: string | null;
  clientKey: string;
  isProduction: boolean;
  notificationUrl: string;
}

export function MidtransSettings({ tier }: { tier: string }) {
  const confirm = useConfirm();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [serverKey, setServerKey] = useState("");
  const [clientKey, setClientKey] = useState("");
  const [isProduction, setIsProduction] = useState(false);
  const [saving, setSaving] = useState(false);
  const disabled = tier === "FREE";

  async function load() {
    const res = await fetch("/api/settings/midtrans");
    if (!res.ok) return;
    const data: Settings = await res.json();
    setSettings(data);
    setClientKey(data.clientKey);
    setIsProduction(data.isProduction);
  }

  useEffect(() => {
    load();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings/midtrans", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serverKey, clientKey, isProduction }),
      });
      if (res.ok) {
        setServerKey("");
        toast({ variant: "success", title: "Midtrans account connected" });
        await load();
      } else {
        toast({ variant: "destructive", title: (await res.json()).error || "Failed to save" });
      }
    } catch {
      toast({ variant: "destructive", title: "Server connection error" });
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    const ok = await confirm({
      title: "Disconnect Midtrans?",
      description:
        "Klien tidak bisa lagi membayar online. Link bayar yang sudah dibuat tidak akan terverifikasi otomatis.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    await fetch("/api/settings/midtrans", { method: "DELETE" });
    toast({ variant: "success", title: "Midtrans disconnected" });
    await load();
  };

  if (!settings) return null;

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <h3 className="font-serif text-sm font-bold">Pembayaran Online (akun Midtrans Anda)</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Uang klien masuk langsung ke akun Midtrans Anda. Ambil key di dashboard Midtrans, menu Settings → Access Keys.
        </p>
      </div>
      {disabled && <p className="text-xs italic text-muted-foreground">* Tersedia untuk paket PRO & Bisnis.</p>}
      <p className="text-xs">
        Status:{" "}
        <strong>
          {settings.configured ? `Terhubung (server key ${settings.serverKeyHint})` : "Belum terhubung"}
        </strong>
      </p>
      <Input type="password" autoComplete="off" placeholder="Server Key" value={serverKey} onChange={(e) => setServerKey(e.target.value)} required disabled={disabled} />
      <Input placeholder="Client Key" value={clientKey} onChange={(e) => setClientKey(e.target.value)} required disabled={disabled} />
      <label className="flex items-center gap-2 text-xs">
        <Switch checked={isProduction} onCheckedChange={setIsProduction} disabled={disabled} />
        Mode Production (matikan untuk Sandbox)
      </label>
      <p className="break-all text-[11px] text-muted-foreground">
        Cadangan: isi Payment Notification URL di dashboard Midtrans dengan {settings.notificationUrl}
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || disabled}>
          {saving ? "Menguji key..." : "Simpan"}
        </Button>
        {settings.configured && (
          <Button type="button" size="sm" variant="outline" onClick={disconnect}>
            Putuskan
          </Button>
        )}
      </div>
    </form>
  );
}
