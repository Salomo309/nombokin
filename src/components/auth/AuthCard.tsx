import Link from "next/link";
import { Logo } from "@/components/shared/Logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12">
      <div className="w-full max-w-md space-y-8">
        <div className="flex justify-center">
          <Link href="/">
            <Logo iconClassName="h-10 w-10" textClassName="text-2xl" />
          </Link>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {children}
            <p className="text-center text-xs">
              <Link href="/login" className="font-semibold text-primary hover:underline">
                Kembali ke halaman masuk
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
