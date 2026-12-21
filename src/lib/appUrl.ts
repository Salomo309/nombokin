// Asal publik aplikasi. Di belakang nginx, request.url bisa menunjuk localhost.
export function appUrl(fallback?: string): string {
  return (process.env.NEXT_PUBLIC_APP_URL || fallback || "http://localhost:3000").replace(/\/$/, "");
}
