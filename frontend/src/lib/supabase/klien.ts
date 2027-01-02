import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface KonfigSupabase {
  url: string;
  kunci: string;
}

declare global {
  interface Window {
    __RACIKDATA_UJI_SUPABASE__?: KonfigSupabase;
  }
}

let klienTersimpan: SupabaseClient | null = null;
let kunciKonfigTersimpan = "";

function validKonfig(url?: string, kunci?: string): KonfigSupabase | null {
  const u = url?.trim() ?? "";
  const k = kunci?.trim() ?? "";
  if (!u || !k || u.includes("GANTI") || k.includes("GANTI")) {
    return null;
  }
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return { url: parsed.origin, kunci: k };
  } catch {
    return null;
  }
}

export function ambilKonfigSupabase(): KonfigSupabase | null {
  const dariEnv = validKonfig(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (dariEnv) {
    return dariEnv;
  }

  // Fallback khusus uji lokal/CI ketika variabel Supabase tidak dipasang saat build.
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "localhost") &&
    window.__RACIKDATA_UJI_SUPABASE__
  ) {
    return validKonfig(
      window.__RACIKDATA_UJI_SUPABASE__.url,
      window.__RACIKDATA_UJI_SUPABASE__.kunci,
    );
  }

  return null;
}

export function ambilKlienSupabase(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }

  const konfig = ambilKonfigSupabase();
  if (!konfig) {
    return null;
  }

  const sidik = `${konfig.url}::${konfig.kunci.slice(0, 16)}`;
  if (klienTersimpan && kunciKonfigTersimpan === sidik) {
    return klienTersimpan;
  }

  klienTersimpan = createClient(konfig.url, konfig.kunci, {
    auth: {
      flowType: "pkce",
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
      storageKey: "racikdata-auth-token",
    },
  });
  kunciKonfigTersimpan = sidik;
  return klienTersimpan;
}
