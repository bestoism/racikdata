import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

interface ManifestKemasan {
  versiMesin?: string;
  urlWorker?: string;
  urlBundel?: string;
  urlContohCsv?: string;
}

function bacaManifestKemasan(): ManifestKemasan {
  const jalur = path.resolve(
    process.cwd(),
    "public",
    "racik-mesin-manifest.json",
  );
  if (!fs.existsSync(jalur)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(jalur, "utf8")) as ManifestKemasan;
  } catch {
    return {};
  }
}

function ambilOriginSupabase(): string | null {
  const nilai = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!nilai || nilai.includes("GANTI")) {
    return null;
  }
  try {
    const parsed = new URL(nilai);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

const manifest = bacaManifestKemasan();
const originSupabase = ambilOriginSupabase();

const sumberConnect = [
  "'self'",
  "http://localhost:8000",
  ...(originSupabase ? [originSupabase] : []),
  "https://*.onrender.com",
  "https://cdn.jsdelivr.net",
].join(" ");

const kebijakanCspReportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src ${sumberConnect}`,
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_VERSI_MESIN: manifest.versiMesin ?? "0.0.0",
    NEXT_PUBLIC_URL_WORKER_MESIN: manifest.urlWorker ?? "/mesin-worker.mjs",
    NEXT_PUBLIC_URL_BUNDEL_MESIN: manifest.urlBundel ?? "/racik-mesin.json",
    NEXT_PUBLIC_URL_CONTOH_CSV: manifest.urlContohCsv ?? "/contoh-pelanggan.csv",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: kebijakanCspReportOnly,
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
