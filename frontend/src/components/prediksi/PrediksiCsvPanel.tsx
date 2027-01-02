"use client";

import { useMemo, useState } from "react";
import { PitaKolom } from "@/components/kontrak/PitaKolom";
import { BATAS_UKURAN_FILE_BYTE } from "@/lib/mesin/konstanta";
import type { HasilPrediksi, KontrakData } from "@/lib/mesin/tipe";
import { formatSkor } from "@/lib/model/penjelasan";
import {
  bersihkanNamaFileUnduh,
  unduhCsvDenganBom,
} from "@/lib/prediksi/bantu";
import { adalahKolomPribadi } from "@/lib/resep/sanitasi";

interface PropsPrediksiCsvPanel {
  eksperimenNama: string;
  target: string;
  fitur: string[];
  kontrak: KontrakData | null;
  kolomPribadiKontrak: Set<string>;
  desimalBawaan: "." | ",";
  sedangProses: boolean;
  onJalankanPrediksiCsv: (opsi: {
    file: File;
    desimal: "." | ",";
    abaikanKolom: string[];
  }) => Promise<void>;
  hasil: HasilPrediksi | null;
}

export function PrediksiCsvPanel({
  eksperimenNama,
  target,
  fitur,
  kontrak,
  kolomPribadiKontrak,
  desimalBawaan,
  sedangProses,
  onJalankanPrediksiCsv,
  hasil,
}: PropsPrediksiCsvPanel) {
  const [fileDipilih, setFileDipilih] = useState<File | null>(null);
  const [desimal, setDesimal] = useState<"." | ",">(desimalBawaan);
  const [kolomDiabaikan, setKolomDiabaikan] = useState<Set<string>>(new Set());
  const [galatFile, setGalatFile] = useState<string>("");

  const setFitur = useMemo(() => new Set(fitur), [fitur]);

  const kolomKontrakTanpaTarget = useMemo(() => {
    if (!kontrak) {
      return [];
    }
    return kontrak.kolom.filter((k) => k.nama !== target);
  }, [kontrak, target]);

  const kolomNonFiturBolehDiabaikan = useMemo(
    () => kolomKontrakTanpaTarget.filter((k) => !setFitur.has(k.nama)),
    [kolomKontrakTanpaTarget, setFitur],
  );

  const kolomFiturTerkunci = useMemo(
    () => kolomKontrakTanpaTarget.filter((k) => setFitur.has(k.nama)),
    [kolomKontrakTanpaTarget, setFitur],
  );

  const handlePilihFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setGalatFile("");
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setFileDipilih(null);
      return;
    }
    if (f.size > BATAS_UKURAN_FILE_BYTE) {
      setFileDipilih(null);
      setGalatFile(
        "Ukuran berkas melebihi batas 10 MB. Pilih berkas yang lebih kecil.",
      );
      return;
    }
    setFileDipilih(f);
  };

  const toggleAbaikan = (namaKolom: string) => {
    if (setFitur.has(namaKolom)) {
      return;
    }
    setKolomDiabaikan((prev) => {
      const baru = new Set(prev);
      if (baru.has(namaKolom)) {
        baru.delete(namaKolom);
      } else {
        baru.add(namaKolom);
      }
      return baru;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGalatFile("");
    if (!fileDipilih) {
      setGalatFile("Pilih berkas CSV baru terlebih dahulu.");
      return;
    }
    // Target selalu dikecualikan dari pemeriksaan kontrak pada data baru.
    const daftarAbaikan = Array.from(
      new Set([target, ...Array.from(kolomDiabaikan)]),
    );
    await onJalankanPrediksiCsv({
      file: fileDipilih,
      desimal,
      abaikanKolom: daftarAbaikan,
    });
  };

  const handleUnduhCsv = () => {
    if (!hasil || hasil.ditolak) {
      return;
    }
    const slug = bersihkanNamaFileUnduh(eksperimenNama, "model");
    unduhCsvDenganBom(hasil.csv_aman, `prediksi-${slug}.csv`);
  };

  return (
    <section
      data-testid="panel-prediksi-csv"
      className="rounded-panel border border-garis bg-panel p-5"
    >
      <div className="mb-3">
        <h2 className="m-0 text-[16px] font-semibold text-teks">
          Prediksi berkas CSV baru
        </h2>
        <p className="mt-1 mb-0 text-[13px] text-redup">
          Berkas baru diproses sepenuhnya di browser, tidak dikirim ke server,
          dan tidak menjadi versi data proyek. Kolom target{" "}
          <strong className="text-teks">{target}</strong> otomatis dikecualikan
          dari pemeriksaan kontrak.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="input-csv-prediksi"
              className="mb-1 block text-[12px] font-medium text-teks"
            >
              Berkas CSV baru (maksimal 10 MB)
            </label>
            <input
              id="input-csv-prediksi"
              data-testid="input-csv-prediksi"
              type="file"
              accept=".csv,text/csv"
              disabled={sedangProses}
              onChange={handlePilihFile}
              className="w-full rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[12px] text-teks file:mr-2 file:rounded-tombol file:border-0 file:bg-sorot file:px-2.5 file:py-1 file:text-[12px] file:text-teks"
            />
            {fileDipilih && (
              <p className="mt-1 mb-0 text-[11px] text-redup">
                Terpilih: {fileDipilih.name} (
                {(fileDipilih.size / 1024).toFixed(1).replace(".", ",")} KB)
              </p>
            )}
          </div>

          <div className="min-w-0">
            <label
              htmlFor="pilih-desimal-prediksi"
              className="mb-1 block text-[12px] font-medium text-teks"
            >
              Tanda desimal berkas
            </label>
            <select
              id="pilih-desimal-prediksi"
              data-testid="pilih-desimal-prediksi"
              disabled={sedangProses}
              value={desimal}
              onChange={(e) =>
                setDesimal(e.target.value === "," ? "," : ".")
              }
              className="w-full rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
            >
              <option value=".">Titik (contoh: 12.5)</option>
              <option value=",">Koma (contoh: 12,5)</option>
            </select>
          </div>
        </div>

        {kontrak && kolomKontrakTanpaTarget.length > 0 && (
          <div className="rounded-isi border border-garis bg-naik p-3.5">
            <div className="text-[12px] font-medium text-teks">
              Kolom non-fitur yang boleh diabaikan saat pemeriksaan kontrak
            </div>
            <p className="mt-1 mb-2 text-[12px] text-redup">
              Kolom yang dipakai sebagai fitur model tidak boleh diabaikan agar
              prediksi tetap sah.
            </p>
            <div className="flex flex-wrap gap-2">
              {kolomNonFiturBolehDiabaikan.map((k) => {
                const cekId = `abaikan-prediksi-${k.nama}`;
                return (
                  <label
                    key={k.nama}
                    htmlFor={cekId}
                    className="inline-flex items-center gap-1.5 rounded-tombol border border-garis bg-panel px-2.5 py-1 text-[12px] text-teks"
                  >
                    <input
                      id={cekId}
                      data-testid={`cek-abaikan-prediksi-${k.nama}`}
                      type="checkbox"
                      disabled={sedangProses}
                      checked={kolomDiabaikan.has(k.nama)}
                      onChange={() => toggleAbaikan(k.nama)}
                    />
                    <span>Abaikan {k.nama}</span>
                  </label>
                );
              })}

              {kolomFiturTerkunci.map((k) => {
                const cekId = `kunci-fitur-${k.nama}`;
                return (
                  <label
                    key={k.nama}
                    htmlFor={cekId}
                    title="Kolom fitur tidak boleh diabaikan"
                    className="inline-flex items-center gap-1.5 rounded-tombol border border-garis bg-panel px-2.5 py-1 text-[12px] text-redup opacity-70"
                  >
                    <input
                      id={cekId}
                      data-testid={`kunci-fitur-prediksi-${k.nama}`}
                      type="checkbox"
                      disabled
                      checked={false}
                      readOnly
                    />
                    <span>{k.nama} (fitur, wajib diperiksa)</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {galatFile && (
          <p role="alert" className="m-0 text-[13px] text-buruk">
            {galatFile}
          </p>
        )}

        <div>
          <button
            type="submit"
            data-testid="tombol-prediksi-csv"
            disabled={sedangProses || !fileDipilih}
            className="rounded-tombol border-0 bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar hover:opacity-95 disabled:opacity-50"
          >
            Periksa dan prediksi CSV
          </button>
        </div>
      </form>

      {hasil && hasil.ditolak && (
        <div
          data-testid="ditolak-prediksi-csv"
          role="alert"
          className="mt-5 rounded-isi border border-buruk bg-naik p-4"
        >
          <p className="mt-0 mb-3 text-[13px] font-medium text-buruk">
            Data baru berstatus ditolak oleh kontrak, sehingga prediksi
            dihentikan. Nomor baris di bawah mengikuti berkas CSV baru yang baru
            diunggah.
          </p>
          <PitaKolom
            kolomKontrak={kolomKontrakTanpaTarget}
            temuan={hasil.temuan}
            jumlahBaris={hasil.jumlah_baris}
            status="ditolak"
            kolomDiabaikan={hasil.kolom_diabaikan.filter((c) => c !== target)}
            judul="Pemeriksaan kontrak data baru"
          />
        </div>
      )}

      {hasil && !hasil.ditolak && (
        <div data-testid="hasil-prediksi-csv" className="mt-5 grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-isi border border-garis bg-naik p-4">
            <div>
              <div className="text-[14px] font-semibold text-teks">
                Prediksi selesai untuk{" "}
                <span data-testid="jumlah-baris-prediksi">
                  {hasil.jumlah_baris.toLocaleString("id-ID")}
                </span>{" "}
                baris
              </div>
              <div className="mt-1 text-[12px] text-redup">
                Menampilkan maksimal 100 baris pertama. Kolom data pribadi
                disamarkan di tampilan ini; berkas unduhan CSV memuat data asli
                seperti yang kamu unggah.
              </div>
            </div>
            <button
              type="button"
              data-testid="tombol-unduh-hasil-prediksi"
              onClick={handleUnduhCsv}
              className="rounded-tombol border-0 bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar hover:opacity-95"
            >
              Unduh hasil prediksi (CSV)
            </button>
          </div>

          <div
            data-testid="ringkasan-prediksi-csv"
            className="rounded-isi border border-garis bg-naik p-4"
          >
            <h3 className="m-0 text-[14px] font-semibold text-teks">
              Ringkasan hasil prediksi
            </h3>
            {hasil.ringkasan.jenis === "klasifikasi" ? (
              <div className="mt-2 flex flex-wrap gap-3">
                {Object.entries(hasil.ringkasan.hitung).map(([kelas, jml]) => (
                  <div
                    key={kelas}
                    className="rounded-tombol border border-garis bg-panel px-3 py-1.5 text-[12px]"
                  >
                    <span className="text-redup">Kelas </span>
                    <strong className="text-teks">{kelas}</strong>:{" "}
                    <span className="font-mono text-teks">
                      {jml.toLocaleString("id-ID")}
                    </span>{" "}
                    baris (
                    {((jml / Math.max(1, hasil.jumlah_baris)) * 100)
                      .toFixed(1)
                      .replace(".", ",")}
                    %)
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-4 text-[13px]">
                <span>
                  Minimum:{" "}
                  <strong className="font-mono text-teks">
                    {formatSkor(hasil.ringkasan.min)}
                  </strong>
                </span>
                <span>
                  Median:{" "}
                  <strong className="font-mono text-teks">
                    {formatSkor(hasil.ringkasan.median)}
                  </strong>
                </span>
                <span>
                  Rata-rata:{" "}
                  <strong className="font-mono text-teks">
                    {formatSkor(hasil.ringkasan.rata_rata)}
                  </strong>
                </span>
                <span>
                  Maksimum:{" "}
                  <strong className="font-mono text-teks">
                    {formatSkor(hasil.ringkasan.maks)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {hasil.temuan.length > 0 && (
            <div className="rounded-isi border border-awas bg-naik p-4">
              <PitaKolom
                kolomKontrak={kolomKontrakTanpaTarget}
                temuan={hasil.temuan}
                jumlahBaris={hasil.jumlah_baris}
                status="peringatan"
                kolomDiabaikan={hasil.kolom_diabaikan.filter(
                  (c) => c !== target,
                )}
                judul="Peringatan kontrak data baru"
              />
            </div>
          )}

          <div
            tabIndex={0}
            role="region"
            aria-label="Pratinjau hasil prediksi"
            className="max-w-full overflow-x-auto rounded-isi border border-garis bg-naik"
          >
            <table
              data-testid="tabel-hasil-prediksi"
              className="w-full border-collapse text-left text-[12px]"
            >
              <thead>
                <tr className="border-b border-garis bg-panel text-redup">
                  <th className="px-3 py-2 font-medium">#</th>
                  {hasil.pratinjau.kolom.map((k) => (
                    <th key={k} className="whitespace-nowrap px-3 py-2 font-medium">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hasil.pratinjau.baris.map((baris, idxBaris) => (
                  <tr
                    key={idxBaris}
                    className="border-b border-garis last:border-b-0"
                  >
                    <td className="px-3 py-1.5 font-mono text-redup">
                      {idxBaris + 1}
                    </td>
                    {baris.map((sel, idxKolom) => {
                      const namaKolom = hasil.pratinjau.kolom[idxKolom] ?? "";
                      const disamarkan =
                        namaKolom !== "prediksi" &&
                        adalahKolomPribadi(namaKolom, kolomPribadiKontrak);
                      return (
                        <td
                          key={idxKolom}
                          className={`whitespace-nowrap px-3 py-1.5 ${
                            namaKolom === "prediksi"
                              ? "font-mono font-semibold text-aksen"
                              : "text-teks"
                          }`}
                        >
                          {disamarkan
                            ? "*** (disamarkan)"
                            : sel === null || sel === undefined
                              ? ""
                              : String(sel)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
