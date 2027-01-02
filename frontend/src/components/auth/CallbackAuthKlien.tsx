"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { sanitasiTujuan } from "@/lib/auth/tujuan";
import { ambilKlienSupabase } from "@/lib/supabase/klien";

interface HasilTukarKode {
  ok: boolean;
  pesan?: string;
}

// Menjamin kode PKCE yang sama hanya ditukar satu kali walau React Strict Mode menjalankan efek dua kali.
const penukaranBerjalan = new Map<string, Promise<HasilTukarKode>>();

function tukarKodeSekali(code: string): Promise<HasilTukarKode> {
  const ada = penukaranBerjalan.get(code);
  if (ada) {
    return ada;
  }

  const janji = (async (): Promise<HasilTukarKode> => {
    const klien = ambilKlienSupabase();
    if (!klien) {
      return {
        ok: false,
        pesan: "Layanan akun belum diatur di lingkungan ini.",
      };
    }

    const { error } = await klien.auth.exchangeCodeForSession(code);
    if (error) {
      return {
        ok: false,
        pesan:
          "Gagal menyelesaikan proses masuk GitHub. Tautan mungkin sudah dipakai atau kedaluwarsa.",
      };
    }
    return { ok: true };
  })();

  penukaranBerjalan.set(code, janji);
  return janji;
}

interface PropsCallbackAuthKlien {
  code?: string;
  errorParam?: string;
  errorDescription?: string;
  tujuanMentah?: string;
}

export function CallbackAuthKlien({
  code,
  errorParam,
  errorDescription,
  tujuanMentah,
}: PropsCallbackAuthKlien) {
  const router = useRouter();
  const { segarkanSesi } = useAuth();
  const tujuanAman = sanitasiTujuan(tujuanMentah, "/proyek");

  const [galat, setGalat] = useState<string>("");

  useEffect(() => {
    let aktif = true;

    async function selesaikan(): Promise<void> {
      if (errorParam) {
        if (aktif) {
          const alasan =
            errorParam === "access_denied"
              ? "Login GitHub dibatalkan sebelum selesai."
              : errorDescription || "Login GitHub tidak berhasil diselesaikan.";
          setGalat(alasan);
        }
        return;
      }

      if (code) {
        const hasil = await tukarKodeSekali(code);
        if (!aktif) {
          return;
        }
        if (!hasil.ok) {
          setGalat(hasil.pesan ?? "Login GitHub gagal diselesaikan.");
          return;
        }
        await segarkanSesi();
        if (aktif) {
          router.replace(tujuanAman);
        }
        return;
      }

      const klien = ambilKlienSupabase();
      if (klien) {
        const { data } = await klien.auth.getSession();
        if (aktif && data.session) {
          await segarkanSesi();
          router.replace(tujuanAman);
          return;
        }
      }

      if (aktif) {
        setGalat("Kode login tidak ditemukan. Silakan ulangi proses masuk.");
      }
    }

    void selesaikan();
    return () => {
      aktif = false;
    };
  }, [code, errorDescription, errorParam, router, segarkanSesi, tujuanAman]);

  return (
    <section aria-labelledby="judul-callback" className="max-w-[540px]">
      <h1
        id="judul-callback"
        className="m-0 mb-3 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
      >
        Menyelesaikan login
      </h1>

      <div className="rounded-panel bg-panel p-[18px]">
        {galat ? (
          <div>
            <p
              role="alert"
              data-testid="galat-callback"
              className="mt-0 mb-4 text-[14px] text-buruk"
            >
              {galat}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/masuk?tujuan=${encodeURIComponent(tujuanAman)}`}
                data-testid="tombol-coba-lagi-login"
                className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
              >
                Coba lagi
              </Link>
              <Link
                href="/proyek/awal/data"
                className="inline-flex items-center rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks no-underline hover:border-[#4a5047]"
              >
                Kembali ke mode coba
              </Link>
            </div>
          </div>
        ) : (
          <p className="m-0 text-[14px] text-redup">
            Sedang memverifikasi sesi GitHub dan mengembalikanmu ke halaman
            sebelumnya...
          </p>
        )}
      </div>
    </section>
  );
}
