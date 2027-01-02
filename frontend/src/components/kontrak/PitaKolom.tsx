"use client";

import { useState } from "react";
import type { AturanKolom, TemuanKontrak } from "@/lib/mesin/tipe";

interface PropsPitaKolom {
  kolomKontrak: AturanKolom[];
  temuan: TemuanKontrak[];
  jumlahBaris: number;
  status: "lolos" | "peringatan" | "ditolak";
  kolomDiabaikan?: string[];
  judul?: string;
}

const JUMLAH_SEGMEN = 25;

export function PitaKolom({
  kolomKontrak,
  temuan,
  jumlahBaris,
  status,
  kolomDiabaikan = [],
  judul,
}: PropsPitaKolom) {
  const [kolomDipilih, setKolomDipilih] = useState<string | null>(null);

  const diabaikanSet = new Set(kolomDiabaikan);
  const kolomAktif = kolomKontrak.filter((k) => !diabaikanSet.has(k.nama));
  const totalBarisAman = Math.max(1, jumlahBaris);

  const temuanDipilih = kolomDipilih
    ? temuan.filter((t) => t.kolom === kolomDipilih)
    : [];

  return (
    <div data-testid="komponen-pita-kolom" className="min-w-0">
      {judul && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="m-0 text-[15px] font-semibold text-teks">{judul}</h3>
          <span
            data-testid="pita-status-badge"
            className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
              status === "ditolak"
                ? "text-buruk"
                : status === "peringatan"
                  ? "text-awas"
                  : "text-baik"
            }`}
          >
            <span className="inline-block h-2 w-2 rounded-[2px] bg-current" />
            {status === "ditolak"
              ? "Ditolak"
              : status === "peringatan"
                ? "Peringatan"
                : "Lolos"}
          </span>
        </div>
      )}

      <p className="mt-0 mb-2 text-[12px] text-redup">
        Tiap lajur adalah satu kolom dari{" "}
        {jumlahBaris > 0 ? `${jumlahBaris.toLocaleString("id-ID")} baris` : "data yang diperiksa"}
        . Potongan merah menandai contoh baris yang melanggar (mesin menampilkan
        maksimal 5 contoh baris per aturan, jadi ini bukan jaminan baris lain
        bebas pelanggaran).
      </p>

      {kolomDiabaikan.length > 0 && (
        <p
          data-testid="info-kolom-diabaikan"
          className="mt-0 mb-2 text-[12px] text-awas"
        >
          Kolom diabaikan saat pemeriksaan ini: {kolomDiabaikan.join(", ")}.
          Kontrak tersimpan tidak diubah.
        </p>
      )}

      {kolomAktif.length > 0 && (
        <div
          tabIndex={0}
          role="region"
          aria-label="Pita kolom pemeriksaan kontrak"
          className="max-w-full overflow-x-auto pb-1"
        >
          <div
            className="grid items-end gap-1"
            style={{
              gridTemplateColumns: `repeat(${kolomAktif.length}, minmax(70px, 1fr))`,
            }}
          >
            {kolomAktif.map((k) => {
              const temuanKolom = temuan.filter((t) => t.kolom === k.nama);
              const totalPelanggaran = temuanKolom.reduce(
                (s, t) => s + t.jumlah,
                0,
              );
              const contohBaris = temuanKolom.flatMap((t) => t.contoh_baris);
              const adaTolak = temuanKolom.some((t) => t.tingkat === "tolak");
              const adaPeringatan = temuanKolom.some(
                (t) => t.tingkat === "peringatan",
              );
              const segmenKena = new Set<number>();

              for (const b of contohBaris) {
                const posisi = Math.min(
                  JUMLAH_SEGMEN - 1,
                  Math.max(
                    0,
                    Math.floor(((b - 2) / totalBarisAman) * JUMLAH_SEGMEN),
                  ),
                );
                segmenKena.add(posisi);
              }

              const semuaKolomHilang = temuanKolom.some(
                (t) => t.aturan === "kolom_hilang",
              );

              return (
                <button
                  key={k.nama}
                  type="button"
                  data-testid={`pita-kolom-${k.nama}`}
                  onClick={() =>
                    setKolomDipilih((prev) => (prev === k.nama ? null : k.nama))
                  }
                  aria-pressed={kolomDipilih === k.nama}
                  className="min-w-0 border-0 bg-transparent p-0 text-left"
                >
                  <div className="flex h-[128px] flex-col gap-[1px] overflow-hidden rounded-[5px] bg-panel">
                    {Array.from({ length: JUMLAH_SEGMEN }, (_, idx) => {
                      const melanggar = semuaKolomHilang || segmenKena.has(idx);
                      const warna = melanggar
                        ? adaTolak
                          ? "bg-buruk"
                          : "bg-awas"
                        : "bg-seri1";
                      return <span key={idx} className={`flex-1 ${warna}`} />;
                    })}
                  </div>
                  <span className="mt-1.5 block truncate text-[12px] text-redup hover:text-teks">
                    {k.nama}
                  </span>
                  <span className="block text-[11px] text-redup">
                    {totalPelanggaran > 0
                      ? `${totalPelanggaran} temuan`
                      : adaPeringatan
                        ? "peringatan"
                        : "0 temuan"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {kolomDipilih && (
        <div className="mt-2 rounded-isi border border-garis bg-naik px-3 py-2 text-[12px] text-teks">
          <strong>{kolomDipilih}:</strong>{" "}
          {temuanDipilih.length === 0
            ? "Tidak ada pelanggaran tercatat pada kolom ini."
            : temuanDipilih
                .map(
                  (t) =>
                    `${t.pesan} (${t.jumlah} total, contoh baris: ${t.contoh_baris.length > 0 ? t.contoh_baris.join(", ") : "-"})`,
                )
                .join(" | ")}
        </div>
      )}

      {/* Daftar teks wajib di bawah pita kolom agar tidak hanya mengandalkan warna */}
      <div data-testid="daftar-temuan-teks" className="mt-4 grid gap-2">
        {temuan.length === 0 ? (
          <div className="rounded-isi bg-naik px-3.5 py-3 text-[13px] text-baik">
            Tidak ada pelanggaran ditemukan. Semua aturan pada kontrak terpenuhi.
          </div>
        ) : (
          temuan.map((t, idx) => (
            <div
              key={`${t.kolom ?? "tabel"}-${t.aturan}-${idx}`}
              data-testid={`temuan-item-${t.kolom ?? "tabel"}-${t.aturan}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-isi bg-naik px-3.5 py-3 text-[13px]"
            >
              <div className="min-w-0">
                <div className="font-medium text-teks">
                  <span>{t.kolom ?? "Tabel"}</span>{" "}
                  <span className="text-redup">({t.aturan})</span>:{" "}
                  <span>{t.pesan}</span>
                </div>
                <div className="mt-0.5 text-[12px] text-redup">
                  Jumlah total: <strong className="text-teks">{t.jumlah}</strong>{" "}
                  {t.contoh_baris.length > 0 && (
                    <>
                      | Contoh baris:{" "}
                      <strong className="text-teks">
                        {t.contoh_baris.join(", ")}
                      </strong>
                    </>
                  )}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                  t.tingkat === "tolak" ? "text-buruk" : "text-awas"
                }`}
              >
                <span className="inline-block h-2 w-2 rounded-[2px] bg-current" />
                {t.tingkat === "tolak" ? "Tolak" : "Peringatan"}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
