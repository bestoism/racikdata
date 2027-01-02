"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { sanitasiTujuan } from "@/lib/auth/tujuan";
import { ambilKlienSupabase } from "@/lib/supabase/klien";

interface PropsHalamanMasukKlien {
  tujuanMentah?: string;
}

export function HalamanMasukKlien({ tujuanMentah }: PropsHalamanMasukKlien) {
  const router = useRouter();
  const { pengguna, memuat, supabaseTersedia } = useAuth();
  const tujuanAman = sanitasiTujuan(tujuanMentah, "/proyek");

  const [sedangMasuk, setSedangMasuk] = useState(false);
  const [galat, setGalat] = useState("");

  useEffect(() => {
    if (!memuat && pengguna) {
      router.replace(tujuanAman);
    }
  }, [memuat, pengguna, router, tujuanAman]);

  async function masukDenganGithub(): Promise<void> {
    setGalat("");
    const klien = ambilKlienSupabase();
    if (!klien) {
      setGalat(
        "Layanan akun belum diatur di lingkungan ini. Kamu tetap bisa memakai mode coba tanpa akun.",
      );
      return;
    }

    setSedangMasuk(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?tujuan=${encodeURIComponent(tujuanAman)}`;
      const { error } = await klien.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo,
        },
      });
      if (error) {
        setGalat(
          "Gagal memulai login GitHub. Periksa koneksi jaringan lalu coba lagi.",
        );
        setSedangMasuk(false);
      }
    } catch {
      setGalat(
        "Gagal menghubungi layanan login. Kamu tetap bisa memakai mode coba tanpa akun.",
      );
      setSedangMasuk(false);
    }
  }

  return (
    <section aria-labelledby="judul-masuk" className="max-w-[540px]">
      <header className="mb-[18px]">
        <h1
          id="judul-masuk"
          className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
        >
          Masuk
        </h1>
        <p className="m-0 text-[14px] text-redup">
          Masuk untuk menyimpan daftar proyek dan metadata secara terpisah per
          akun. Isi berkas CSV tetap berada di browser ini.
        </p>
      </header>

      <div className="rounded-panel bg-panel p-[18px]">
        <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
          Lanjutkan dengan akun GitHub
        </h2>
        <p className="m-0 mb-4 text-[13px] text-redup">
          Setelah masuk, kamu akan kembali ke{" "}
          <code data-testid="tujuan-masuk-aman" className="text-teks">
            {tujuanAman}
          </code>
          .
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sedangMasuk || memuat}
            data-testid="tombol-masuk-github"
            onClick={() => void masukDenganGithub()}
            className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {sedangMasuk ? "Mengarahkan ke GitHub..." : "Masuk dengan GitHub"}
          </button>

          <Link
            href="/proyek/awal/data"
            className="inline-flex items-center rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks no-underline hover:border-[#4a5047]"
          >
            Lanjut mode coba tanpa akun
          </Link>
        </div>

        {!memuat && !supabaseTersedia && (
          <p
            data-testid="info-supabase-mati"
            className="mt-4 mb-0 rounded-isi border border-garis bg-naik px-3 py-2.5 text-[13px] text-redup"
          >
            Layanan akun belum aktif di lingkungan ini. Mode coba tanpa akun
            tetap berjalan penuh di browser.
          </p>
        )}

        {galat && (
          <p
            role="alert"
            data-testid="galat-masuk"
            className="mt-4 mb-0 rounded-isi border border-buruk bg-naik px-3 py-2.5 text-[13px] text-buruk"
          >
            {galat}
          </p>
        )}
      </div>
    </section>
  );
}
