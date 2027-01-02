"use client";

import { useState } from "react";
import type {
  BidangFormPrediksi,
  HasilPrediksi,
  KontrakData,
  TugasModel,
} from "@/lib/mesin/tipe";
import { formatSkor } from "@/lib/model/penjelasan";
import {
  hitungNilaiBawaanAngka,
  parseInputAngkaForm,
} from "@/lib/prediksi/bantu";

const NILAI_LAINNYA = "__RACIK_LAINNYA__";

interface PropsFormPrediksiSatuBaris {
  form: BidangFormPrediksi[];
  kontrak: KontrakData | null;
  target: string;
  tugas: TugasModel;
  sedangProses: boolean;
  onPrediksiSatuBaris: (baris: Record<string, unknown>) => Promise<void>;
  hasil: HasilPrediksi | null;
}

function bangunNilaiAwal(
  form: BidangFormPrediksi[],
  kontrak: KontrakData | null,
): Record<string, string> {
  const awal: Record<string, string> = {};
  for (const b of form) {
    if (b.jenis === "angka") {
      const nilai = hitungNilaiBawaanAngka(b, kontrak);
      awal[b.nama] = String(nilai);
    } else {
      const aturan = kontrak?.kolom.find((k) => k.nama === b.nama);
      const daftarSah =
        aturan?.nilai_sah && aturan.nilai_sah.length > 0
          ? aturan.nilai_sah
          : b.pilihan;
      awal[b.nama] = daftarSah[0] ?? "";
    }
  }
  return awal;
}

export function FormPrediksiSatuBaris({
  form,
  kontrak,
  target,
  tugas,
  sedangProses,
  onPrediksiSatuBaris,
  hasil,
}: PropsFormPrediksiSatuBaris) {
  const [nilaiInput, setNilaiInput] = useState<Record<string, string>>(() =>
    bangunNilaiAwal(form, kontrak),
  );
  const [nilaiLainnya, setNilaiLainnya] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const baris: Record<string, unknown> = {};

    for (const b of form) {
      const mentah = nilaiInput[b.nama] ?? "";
      if (b.jenis === "angka") {
        baris[b.nama] = parseInputAngkaForm(mentah);
      } else if (mentah === NILAI_LAINNYA) {
        const teksBaru = (nilaiLainnya[b.nama] ?? "").trim();
        baris[b.nama] = teksBaru.length > 0 ? teksBaru : null;
      } else {
        baris[b.nama] = mentah.length > 0 ? mentah : null;
      }
    }

    await onPrediksiSatuBaris(baris);
  };

  return (
    <section
      data-testid="panel-prediksi-satu-baris"
      className="rounded-panel border border-garis bg-panel p-5"
    >
      <div className="mb-3">
        <h2 className="m-0 text-[16px] font-semibold text-teks">
          Prediksi satu baris
        </h2>
        <p className="mt-1 mb-0 text-[13px] text-redup">
          Nilai bawaan pada kolom angka adalah nilai tengah (median) dari data
          latih. Kamu boleh memakai tanda koma untuk desimal atau mengosongkan
          kolom jika diizinkan kontrak.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {form.map((b) => {
            const inputId = `prediksi-input-${b.nama}`;
            const aturan = kontrak?.kolom.find((k) => k.nama === b.nama);
            const punyaNilaiSah = Boolean(
              aturan?.nilai_sah && aturan.nilai_sah.length > 0,
            );
            const pilihanKategori = punyaNilaiSah
              ? (aturan?.nilai_sah ?? [])
              : b.jenis === "kategori"
                ? b.pilihan
                : [];
            const sedangPilihLainnya =
              b.jenis === "kategori" &&
              !punyaNilaiSah &&
              nilaiInput[b.nama] === NILAI_LAINNYA;

            return (
              <div key={b.nama} className="min-w-0">
                <label
                  htmlFor={inputId}
                  className="mb-1 block text-[12px] font-medium text-teks"
                >
                  {b.nama}
                  {aturan?.wajib && (
                    <span className="ml-1 text-awas">(wajib)</span>
                  )}
                </label>

                {b.jenis === "angka" ? (
                  <>
                    <input
                      id={inputId}
                      data-testid={`input-baris-${b.nama}`}
                      type="text"
                      inputMode="decimal"
                      disabled={sedangProses}
                      value={nilaiInput[b.nama] ?? ""}
                      onChange={(e) =>
                        setNilaiInput((prev) => ({
                          ...prev,
                          [b.nama]: e.target.value,
                        }))
                      }
                      className="w-full rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
                    />
                    {aturan?.tipe === "bilangan_bulat" && (
                      <span className="mt-0.5 block text-[11px] text-redup">
                        Bilangan bulat
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <select
                      id={inputId}
                      data-testid={`input-baris-${b.nama}`}
                      disabled={sedangProses}
                      value={nilaiInput[b.nama] ?? ""}
                      onChange={(e) =>
                        setNilaiInput((prev) => ({
                          ...prev,
                          [b.nama]: e.target.value,
                        }))
                      }
                      className="w-full rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
                    >
                      <option value="">(Kosong)</option>
                      {pilihanKategori.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                      {!punyaNilaiSah && (
                        <option value={NILAI_LAINNYA}>Lainnya...</option>
                      )}
                    </select>

                    {sedangPilihLainnya && (
                      <div className="mt-2">
                        <label
                          htmlFor={`${inputId}-lainnya`}
                          className="mb-1 block text-[11px] text-redup"
                        >
                          Nilai baru untuk {b.nama}
                        </label>
                        <input
                          id={`${inputId}-lainnya`}
                          data-testid={`input-lainnya-${b.nama}`}
                          type="text"
                          disabled={sedangProses}
                          value={nilaiLainnya[b.nama] ?? ""}
                          onChange={(e) =>
                            setNilaiLainnya((prev) => ({
                              ...prev,
                              [b.nama]: e.target.value,
                            }))
                          }
                          placeholder="Ketik nilai kategori baru"
                          className="w-full rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] text-teks"
                        />
                        <p className="mt-1 mb-0 text-[11px] text-awas">
                          Model belum pernah melihat nilai ini sebelumnya.
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            data-testid="tombol-prediksi-satu-baris"
            disabled={sedangProses || form.length === 0}
            className="rounded-tombol border-0 bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar hover:opacity-95 disabled:opacity-50"
          >
            Prediksi satu baris
          </button>
          <button
            type="button"
            disabled={sedangProses}
            onClick={() => {
              setNilaiInput(bangunNilaiAwal(form, kontrak));
              setNilaiLainnya({});
            }}
            className="rounded-tombol border border-garis bg-naik px-3 py-2 text-[12px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
          >
            Kembalikan nilai bawaan
          </button>
        </div>
      </form>

      {hasil && hasil.ditolak && (
        <div
          data-testid="temuan-satu-baris"
          role="alert"
          className="mt-4 rounded-isi border border-buruk bg-naik p-4"
        >
          <h3 className="m-0 text-[14px] font-semibold text-buruk">
            Input ditolak kontrak
          </h3>
          <p className="mt-1 mb-2 text-[12px] text-redup">
            Perbaiki kolom berikut agar sesuai aturan kontrak sebelum prediksi
            dibuat.
          </p>
          <ul className="m-0 grid gap-1.5 pl-4 text-[13px] text-teks">
            {hasil.temuan.map((t, idx) => (
              <li key={`${t.kolom ?? "tabel"}-${t.aturan}-${idx}`}>
                <strong>{t.kolom ?? "Data"}</strong> ({t.aturan}): {t.pesan}
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasil && !hasil.ditolak && (
        <div
          data-testid="hasil-prediksi-satu-baris"
          className="mt-4 rounded-isi border border-garis bg-naik p-4"
        >
          <div className="text-[12px] text-redup">
            Hasil prediksi {target}:
          </div>
          <div
            data-testid="nilai-prediksi-satu-baris"
            className="mt-1 font-mono text-[22px] font-bold text-teks"
          >
            {tugas === "regresi" && typeof hasil.prediksi[0] === "number"
              ? formatSkor(hasil.prediksi[0], 3)
              : String(hasil.prediksi[0] ?? "-")}
          </div>
          {hasil.temuan.length > 0 && (
            <div className="mt-3 rounded-isi border border-awas bg-panel px-3 py-2 text-[12px] text-awas">
              <strong className="block text-teks">Peringatan kontrak:</strong>
              <ul className="mt-1 mb-0 pl-4">
                {hasil.temuan.map((t, idx) => (
                  <li key={`${t.kolom ?? "tabel"}-${t.aturan}-${idx}`}>
                    {t.kolom ?? "Data"} ({t.aturan}): {t.pesan}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
