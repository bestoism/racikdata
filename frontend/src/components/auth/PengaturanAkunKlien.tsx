"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";

export function PengaturanAkunKlien() {
  const { pengguna, memuat, keluar } = useAuth();
  const [hapusDataLokal, setHapusDataLokal] = useState(false);
  const [sedangKeluar, setSedangKeluar] = useState(false);
  const [pesan, setPesan] = useState("");
  const [galat, setGalat] = useState("");

  async function tanganiKeluar(): Promise<void> {
    setSedangKeluar(true);
    setPesan("");
    setGalat("");
    try {
      const hasil = await keluar({ hapusDataLokal });
      if (hasil.galatLokal) {
        setGalat(hasil.galatLokal);
      } else {
        setPesan(
          hapusDataLokal
            ? "Berhasil keluar dari perangkat ini dan data lokal akun telah dihapus."
            : "Berhasil keluar dari perangkat ini.",
        );
      }
    } finally {
      setSedangKeluar(false);
    }
  }

  return (
    <section aria-labelledby="judul-pengaturan">
      <header className="mb-[18px]">
        <h1
          id="judul-pengaturan"
          className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
        >
          Pengaturan
        </h1>
        <p className="m-0 max-w-[62ch] text-[14px] text-redup">
          Akun dan penyimpanan lokal di browser ini.
        </p>
      </header>

      <div className="grid gap-3">
        <div className="rounded-panel bg-panel p-[18px]">
          <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">Akun</h2>

          {memuat ? (
            <p className="m-0 text-[14px] text-redup">Memeriksa sesi...</p>
          ) : pengguna ? (
            <div>
              <p
                data-testid="status-akun-masuk"
                className="m-0 mb-3 text-[14px] text-teks"
              >
                Masuk sebagai{" "}
                <strong>
                  {pengguna.user_metadata?.user_name ??
                    pengguna.email ??
                    "Pengguna GitHub"}
                </strong>
                .
              </p>

              <label className="mb-4 flex items-center gap-2.5 text-[13px] text-teks">
                <input
                  type="checkbox"
                  checked={hapusDataLokal}
                  data-testid="cek-hapus-data-keluar"
                  onChange={(e) => setHapusDataLokal(e.target.checked)}
                  className="h-4 w-4 accent-lime"
                />
                <span>
                  Hapus data lokal saya dari perangkat ini saat keluar
                  (disarankan di perangkat bersama)
                </span>
              </label>

              <button
                type="button"
                disabled={sedangKeluar}
                data-testid="tombol-keluar-akun"
                onClick={() => void tanganiKeluar()}
                className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-buruk hover:border-buruk disabled:opacity-45"
              >
                {sedangKeluar ? "Keluar..." : "Keluar dari perangkat ini"}
              </button>
            </div>
          ) : (
            <div>
              <p className="m-0 mb-3 text-[14px] text-redup">
                Belum ada akun yang masuk. Saat ini kamu berada di mode coba
                tanpa akun.
              </p>
              <Link
                href="/masuk?tujuan=/pengaturan"
                className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
              >
                Masuk dengan GitHub
              </Link>
            </div>
          )}

          {pesan && (
            <p
              role="status"
              data-testid="pesan-pengaturan"
              className="mt-4 mb-0 text-[13px] text-baik"
            >
              {pesan}
            </p>
          )}
          {galat && (
            <p
              role="alert"
              data-testid="galat-pengaturan"
              className="mt-4 mb-0 text-[13px] text-buruk"
            >
              {galat}
            </p>
          )}
        </div>

        <div className="rounded-panel bg-panel p-[18px]">
          <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
            Penyimpanan berkas
          </h2>
          <p className="m-0 text-[13px] text-redup">
            Isi berkas CSV tersimpan di browser ini dan dipisahkan per akun.
            Penyimpanan berkas ke cloud belum diaktifkan.
          </p>
        </div>
      </div>
    </section>
  );
}
