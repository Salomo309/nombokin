import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Host pihak ketiga yang benar-benar dipakai browser:
// - snap.js dimuat dinamis dari app.midtrans.com (settings → upgrade)
// - snap.pay() membuka popup + butuh koneksi ke host Midtrans
const MIDTRANS_HOSTS = [
  "https://app.midtrans.com",
  "https://app.sandbox.midtrans.com",
].join(" ");

// CSP level 2. Catatan: 'unsafe-inline' pada script masih wajib karena Next
// menyuntik bootstrap script inline dan snap.js ditambahkan lewat
// document.createElement tanpa nonce. Yang dikuatkan: connect/img/frame/
// object/base/form — yaitu surface yang paling sering dipakai exfiltrate data.
// Upgrade ke nonce-based CSP kapan snap.js bisa membawa nonce (lihat docs).
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${MIDTRANS_HOSTS}${isDev ? " 'unsafe-eval'" : ""}`,
  // Tailwind + recharts + Radix menyuntik style inline.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${MIDTRANS_HOSTS} https://api.midtrans.com https://api.sandbox.midtrans.com${
    isDev ? " ws: wss: http:" : ""
  }`,
  `frame-src ${MIDTRANS_HOSTS} https://*.midtrans.com`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Hanya produksi: mencegah mixed content & HTTP yang tidak sengaja.
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Hanya dihormati browser atas HTTPS — aman tetap aktif saat prod masih HTTP.
  // Tanpa `preload`: pendaftaran ke hstspreload.org berdampak ke seluruh subdomain
  // dan harus jadi keputusan tersendiri.
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  serverExternalPackages: ["pdfmake"],
  // Unggahan setelah build tidak disajikan dari public/, jadi diteruskan ke route.
  async rewrites() {
    return [{ source: "/uploads/:file", destination: "/api/files/:file" }];
  },
  experimental: {
    serverActions: {
      allowedOrigins: ["localhost:3000"],
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
      {
        protocol: "https",
        hostname: "*.neon.tech",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/api/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
