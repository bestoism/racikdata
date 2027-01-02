"use client";

import { useState } from "react";
import { BATAS_PANJANG_POLA } from "@/lib/kontrak/validasi";
import {
  DAFTAR_TIPE_KOLOM,
  type AturanKolom,
  type HasilBandingkanKontrak,
  type KontrakData,
  type TipeKolom,
} from "@/lib/mesin/tipe";

const LABEL_TIPE: Record<TipeKolom, string> = {
  teks: "teks",
  bilangan_bulat: "bilangan bulat",
  desimal: "desimal",
  tanggal: "tanggal",
  boolean: "boolean",
  kategori: "kategori",
};

interface PropsEditorKontrak {
  kontrak: KontrakData;
  catatan: string;
  bacaSaja: boolean;
  galatKolom: Record<string, string[]>;
  galatPolaPython: Record<string, string>;
  perbandingan: HasilBandingkanKontrak | null;
  sedangProses: boolean;
  onUbahKontrak: (baru: KontrakData) => void;
  onUbahCatatan: (catatan: string) => void;
  onValidasiPola: (namaKolom: string, pola: string) => void;
}

export function EditorKontrak({
  kontrak,
  catatan,
  bacaSaja,
  galatKolom,
  galatPolaPython,
  perbandingan,
  sedangProses,
  onUbahKontrak,
  onUbahCatatan,
  onValidasiPola,
}: PropsEditorKontrak) {
  const [pesanPribadi, setPesanPribadi] = useState<string>("");

  function ubahKolom(indeks: number, patch: Partial<AturanKolom>): void {
    if (bacaSaja) {
      return;
    }
    const kolomBaru = kontrak.kolom.map((k, idx) => {
      if (idx !== indeks) {
        return k;
      }
      const gabung: AturanKolom = { ...k, ...patch };
      if (gabung.data_pribadi) {
        if (k.nilai_sah && k.nilai_sah.length > 0 && !k.data_pribadi) {
          setPesanPribadi(
            `Kolom ${k.nama} ditandai data pribadi. Daftar nilai sah pada kolom ini dikosongkan agar nilai pribadi tidak tersimpan di kontrak.`,
          );
        }
        delete gabung.nilai_sah;
      }
      if (gabung.tipe !== "bilangan_bulat" && gabung.tipe !== "desimal") {
        delete gabung.min;
        delete gabung.maks;
      }
      return gabung;
    });

    onUbahKontrak({
      ...kontrak,
      kolom: kolomBaru,
    });
  }

  return (
    <div data-testid="editor-kontrak" className="grid min-w-0 gap-3">
      <div className="rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[12px] text-redup">
        Aturan kontrak, termasuk daftar nilai sah, tersimpan di akun saat kamu
        masuk. Untuk kolom data pribadi, daftar nilai sah tidak diizinkan dan
        isinya disamarkan di tampilan pratinjau.
      </div>

      {pesanPribadi && (
        <div
          role="status"
          data-testid="info-data-pribadi"
          className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[13px] text-awas"
        >
          {pesanPribadi}
        </div>
      )}

      {/* Header kontrak */}
      <div className="grid gap-3 md:grid-cols-4">
        <label className="grid gap-1 text-[13px] text-redup">
          <span>Nama kontrak</span>
          <input
            type="text"
            value={kontrak.nama}
            disabled={bacaSaja || sedangProses}
            maxLength={120}
            data-testid="input-nama-kontrak"
            onChange={(e) =>
              onUbahKontrak({ ...kontrak, nama: e.target.value })
            }
            className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks disabled:opacity-65"
          />
        </label>

        <label className="grid gap-1 text-[13px] text-redup">
          <span>
            Versi{" "}
            {perbandingan && (
              <span className="text-lime">
                (usulan: {perbandingan.versi_usulan})
              </span>
            )}
          </span>
          <input
            type="text"
            value={kontrak.versi}
            disabled={bacaSaja || sedangProses}
            data-testid="input-versi-kontrak"
            onChange={(e) =>
              onUbahKontrak({ ...kontrak, versi: e.target.value })
            }
            className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks disabled:opacity-65"
          />
        </label>

        <label className="grid gap-1 text-[13px] text-redup">
          <span>Minimal baris tabel</span>
          <input
            type="number"
            min={0}
            step={1}
            value={kontrak.tabel.min_baris}
            disabled={bacaSaja || sedangProses}
            data-testid="input-min-baris"
            onChange={(e) =>
              onUbahKontrak({
                ...kontrak,
                tabel: {
                  min_baris: Math.max(0, Number(e.target.value || 0)),
                },
              })
            }
            className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks disabled:opacity-65"
          />
        </label>

        <label className="grid gap-1 text-[13px] text-redup">
          <span>Catatan (opsional)</span>
          <input
            type="text"
            value={catatan}
            disabled={bacaSaja || sedangProses}
            maxLength={1000}
            data-testid="input-catatan-kontrak"
            onChange={(e) => onUbahCatatan(e.target.value)}
            className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks disabled:opacity-65"
          />
        </label>
      </div>

      {/* Ringkasan perbandingan versi (jika dibuat dari versi sebelumnya) */}
      {perbandingan && !bacaSaja && (
        <div
          data-testid="ringkasan-bandingkan-kontrak"
          className="rounded-isi border border-garis bg-naik p-3 text-[13px]"
        >
          <div className="font-medium text-teks">
            Perbandingan terhadap versi sebelumnya (usulan versi:{" "}
            <strong data-testid="versi-usulan" className="text-lime">
              {perbandingan.versi_usulan}
            </strong>
            )
          </div>
          {perbandingan.merusak.length === 0 &&
          perbandingan.aman.length === 0 ? (
            <p className="mt-1 mb-0 text-awas">
              Belum ada perubahan aturan dibanding versi sebelumnya. Ubah
              minimal satu aturan sebelum menyimpan atau mengaktifkan.
            </p>
          ) : (
            <div className="mt-2 grid gap-1.5 text-[12px]">
              {perbandingan.merusak.length > 0 && (
                <div>
                  <span className="font-medium text-buruk">
                    Perubahan merusak (menaikkan versi mayor):
                  </span>
                  <ul className="mt-0.5 mb-0 list-disc pl-5 text-teks">
                    {perbandingan.merusak.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {perbandingan.aman.length > 0 && (
                <div>
                  <span className="font-medium text-baik">
                    Perubahan aman (menaikkan versi minor):
                  </span>
                  <ul className="mt-0.5 mb-0 list-disc pl-5 text-teks">
                    {perbandingan.aman.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tabel aturan per kolom */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Tabel aturan kolom kontrak"
        className="max-w-full overflow-x-auto rounded-isi border border-garis bg-bidang"
      >
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-garis text-left text-redup">
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Kolom
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Tipe
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Wajib
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Unik
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Data pribadi
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Min / Maks
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Nilai sah (pisah koma)
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Pola Python (maks {BATAS_PANJANG_POLA})
              </th>
              <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                Jika dilanggar
              </th>
            </tr>
          </thead>
          <tbody>
            {kontrak.kolom.map((k, idx) => {
              const angka =
                k.tipe === "bilangan_bulat" || k.tipe === "desimal";
              const pesanGalat = [
                ...(galatKolom[k.nama] ?? []),
                ...(galatPolaPython[k.nama] ? [galatPolaPython[k.nama]] : []),
              ];

              return (
                <tr
                  key={k.nama}
                  data-testid={`aturan-kolom-${k.nama}`}
                  className="border-b border-garis align-top last:border-0"
                >
                  <td className="px-2.5 py-2 font-medium whitespace-nowrap text-teks">
                    <div>{k.nama}</div>
                    {pesanGalat.length > 0 && (
                      <div
                        role="alert"
                        data-testid={`galat-kolom-${k.nama}`}
                        className="mt-1 max-w-[220px] whitespace-normal text-[12px] font-normal text-buruk"
                      >
                        {pesanGalat.join(" ")}
                      </div>
                    )}
                  </td>

                  <td className="px-2.5 py-2 whitespace-nowrap">
                    <select
                      aria-label={`Tipe aturan ${k.nama}`}
                      data-testid={`aturan-tipe-${k.nama}`}
                      value={k.tipe}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, { tipe: e.target.value as TipeKolom })
                      }
                      className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[13px] text-teks disabled:opacity-65"
                    >
                      {DAFTAR_TIPE_KOLOM.map((t) => (
                        <option key={t} value={t}>
                          {LABEL_TIPE[t]}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="px-2.5 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Wajib ${k.nama}`}
                      data-testid={`aturan-wajib-${k.nama}`}
                      checked={Boolean(k.wajib)}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, { wajib: e.target.checked })
                      }
                      className="h-4 w-4 accent-lime"
                    />
                  </td>

                  <td className="px-2.5 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Unik ${k.nama}`}
                      data-testid={`aturan-unik-${k.nama}`}
                      checked={Boolean(k.unik)}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, { unik: e.target.checked })
                      }
                      className="h-4 w-4 accent-lime"
                    />
                  </td>

                  <td className="px-2.5 py-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Data pribadi ${k.nama}`}
                      data-testid={`aturan-pribadi-${k.nama}`}
                      checked={Boolean(k.data_pribadi)}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, { data_pribadi: e.target.checked })
                      }
                      className="h-4 w-4 accent-lime"
                    />
                  </td>

                  <td className="px-2.5 py-2 whitespace-nowrap">
                    {angka ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="any"
                          placeholder="min"
                          aria-label={`Minimal ${k.nama}`}
                          data-testid={`aturan-min-${k.nama}`}
                          value={k.min ?? ""}
                          disabled={bacaSaja || sedangProses}
                          onChange={(e) =>
                            ubahKolom(idx, {
                              min:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          className="w-[74px] rounded-tombol border border-garis bg-naik px-1.5 py-1 text-[12px] text-teks disabled:opacity-65"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder="maks"
                          aria-label={`Maksimal ${k.nama}`}
                          data-testid={`aturan-maks-${k.nama}`}
                          value={k.maks ?? ""}
                          disabled={bacaSaja || sedangProses}
                          onChange={(e) =>
                            ubahKolom(idx, {
                              maks:
                                e.target.value === ""
                                  ? undefined
                                  : Number(e.target.value),
                            })
                          }
                          className="w-[74px] rounded-tombol border border-garis bg-naik px-1.5 py-1 text-[12px] text-teks disabled:opacity-65"
                        />
                      </div>
                    ) : (
                      <span className="text-[12px] text-redup">tidak ada</span>
                    )}
                  </td>

                  <td className="px-2.5 py-2">
                    <input
                      type="text"
                      aria-label={`Nilai sah ${k.nama}`}
                      data-testid={`aturan-nilai-sah-${k.nama}`}
                      placeholder={
                        k.data_pribadi
                          ? "Dimatikan untuk data pribadi"
                          : "Contoh: Dasar, Plus, Pro"
                      }
                      value={
                        k.data_pribadi ? "" : (k.nilai_sah ?? []).join(", ")
                      }
                      disabled={bacaSaja || sedangProses || k.data_pribadi}
                      onChange={(e) => {
                        const nilai = e.target.value
                          .split(",")
                          .map((v) => v.trim())
                          .filter((v) => v.length > 0);
                        ubahKolom(idx, {
                          nilai_sah: nilai.length > 0 ? nilai : undefined,
                        });
                      }}
                      className="min-w-[170px] rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-teks disabled:opacity-55"
                    />
                  </td>

                  <td className="px-2.5 py-2">
                    <input
                      type="text"
                      aria-label={`Pola ${k.nama}`}
                      data-testid={`aturan-pola-${k.nama}`}
                      placeholder="Regex Python"
                      value={k.pola ?? ""}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, {
                          pola: e.target.value || undefined,
                        })
                      }
                      onBlur={(e) => {
                        if (!bacaSaja && e.target.value.trim()) {
                          onValidasiPola(k.nama, e.target.value);
                        }
                      }}
                      className="min-w-[150px] rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-teks disabled:opacity-65"
                    />
                  </td>

                  <td className="px-2.5 py-2 whitespace-nowrap">
                    <select
                      aria-label={`Tingkat pelanggaran ${k.nama}`}
                      data-testid={`aturan-tingkat-${k.nama}`}
                      value={k.tingkat}
                      disabled={bacaSaja || sedangProses}
                      onChange={(e) =>
                        ubahKolom(idx, {
                          tingkat: e.target.value as "tolak" | "peringatan",
                        })
                      }
                      className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-teks disabled:opacity-65"
                    >
                      <option value="tolak">Tolak</option>
                      <option value="peringatan">Peringatan</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
