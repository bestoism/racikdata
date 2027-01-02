"use client";

import Link from "next/link";
import { VERSI_PYODIDE } from "@/lib/mesin/konstanta";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import {
  formatSkor,
  formatUkuranByte,
  labelAlgoritma,
  nilaiMaePositif,
} from "@/lib/model/penjelasan";
import type {
  EksperimenRekaman,
  ModelLokalRekaman,
  VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import type { HasilPrediksiMemori } from "@/lib/prediksi/memori";

interface PropsKartuUnduhanEksperimen {
  proyekId: string;
  eksperimen: EksperimenRekaman;
  modelLokal: ModelLokalRekaman | null;
  versiDataCocok: VersiDataset | null;
  hasilPrediksiMemori: HasilPrediksiMemori | null;
  versiMesinSekarang: string;
  sertakanDataLatih: boolean;
  onToggleSertakanDataLatih: (nilai: boolean) => void;
  sedangProses: boolean;
  onUnduhHasilPrediksi: () => void;
  onUnduhDataCsv: () => Promise<void>;
  onUnduhModelJoblib: () => Promise<void>;
  onUnduhNotebook: () => Promise<void>;
  onUnduhKartuModel: () => Promise<void>;
  onUnduhPaketZip: () => Promise<void>;
}

export function KartuUnduhanEksperimen({
  proyekId,
  eksperimen,
  modelLokal,
  versiDataCocok,
  hasilPrediksiMemori,
  versiMesinSekarang,
  sertakanDataLatih,
  onToggleSertakanDataLatih,
  sedangProses,
  onUnduhHasilPrediksi,
  onUnduhDataCsv,
  onUnduhModelJoblib,
  onUnduhNotebook,
  onUnduhKartuModel,
  onUnduhPaketZip,
}: PropsKartuUnduhanEksperimen) {
  const versiSaatIni = versiMesinSekarang || VERSI_MESIN_AWAL;
  const bedaVersiMesin =
    Boolean(versiSaatIni) && eksperimen.versiMesin !== versiSaatIni;
  const skorRingkas =
    eksperimen.tugas === "klasifikasi"
      ? `F1 makro uji ${formatSkor(eksperimen.hasil.uji.f1_makro ?? 0)}`
      : `MAE uji ${formatSkor(nilaiMaePositif(eksperimen.hasil.uji.mae ?? 0))}`;

  return (
    <div className="grid min-w-0 gap-4">
      <div className="rounded-panel border border-garis bg-panel p-4">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-redup">
          <span>
            Target: <strong className="text-teks">{eksperimen.target}</strong>
          </span>
          <span>
            Pemenang:{" "}
            <strong className="text-teks">
              {labelAlgoritma(eksperimen.hasil.pemenang)}
            </strong>
          </span>
          <span>
            Skor: <strong className="text-teks">{skorRingkas}</strong>
          </span>
          <span>
            Data:{" "}
            <strong className="text-teks">
              Versi {eksperimen.datasetVersi} ({eksperimen.datasetNama})
            </strong>
          </span>
          <span>
            Versi mesin:{" "}
            <strong className="text-teks">v{eksperimen.versiMesin}</strong>
          </span>
        </div>

        {bedaVersiMesin && (
          <div
            data-testid="info-beda-versi-mesin-unduh"
            className="mt-3 rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
          >
            Eksperimen ini dilatih dengan racik_mesin v{eksperimen.versiMesin},
            sedangkan versi mesin saat ini v{versiSaatIni}. Keterangan versi ini
            juga dicantumkan pada judul kartu model.
          </div>
        )}
      </div>

      {/* Paket lengkap ZIP */}
      <section className="rounded-panel border border-garis bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[16px] font-semibold text-teks">
              Paket lengkap eksperimen (ZIP)
            </h2>
            <p className="mt-1 mb-0 text-[13px] text-redup">
              Berisi kartu model HTML, notebook eksperimen, model joblib, skrip{" "}
              <code className="font-mono text-teks">prediksi.py</code>,{" "}
              <code className="font-mono text-teks">requirements.txt</code>, dan
              kode <code className="font-mono text-teks">racik_mesin</code>{" "}
              untuk dijalankan di Python desktop.
            </p>
          </div>
          <button
            type="button"
            data-testid="tombol-unduh-paket"
            disabled={sedangProses || !modelLokal}
            onClick={() => void onUnduhPaketZip()}
            className="rounded-tombol border-0 bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar hover:opacity-95 disabled:opacity-50"
          >
            Unduh paket ZIP
          </button>
        </div>

        {!modelLokal && (
          <p className="mt-3 mb-0 text-[12px] text-awas">
            Model hanya memiliki metadata di browser ini.{" "}
            <Link
              href={`/proyek/${proyekId}/model`}
              className="font-semibold text-teks underline"
            >
              Latih ulang model di browser ini
            </Link>{" "}
            untuk membuat paket ZIP.
          </p>
        )}

        <div className="mt-4 rounded-isi border border-garis bg-naik p-3.5">
          <label
            htmlFor="cek-sertakan-data-latih"
            className="inline-flex items-start gap-2 text-[13px] text-teks"
          >
            <input
              id="cek-sertakan-data-latih"
              data-testid="cek-sertakan-data-latih"
              type="checkbox"
              disabled={sedangProses || !versiDataCocok}
              checked={Boolean(versiDataCocok) && sertakanDataLatih}
              onChange={(e) => onToggleSertakanDataLatih(e.target.checked)}
              className="mt-0.5"
            />
            <span>Sertakan data latih di dalam paket ZIP</span>
          </label>

          {!versiDataCocok && (
            <p
              data-testid="info-data-latih-tidak-tersedia"
              className="mt-1.5 mb-0 text-[12px] text-redup"
            >
              Versi data latih sudah dihapus atau tidak ada di browser ini.
              Paket ZIP tetap bisa dibuat tanpa berkas data.
            </p>
          )}

          {versiDataCocok && sertakanDataLatih && (
            <p
              data-testid="peringatan-sertakan-data"
              role="alert"
              className="mt-2 mb-0 text-[12px] text-awas"
            >
              Perhatian: berkas data latih asli ({versiDataCocok.namaFile}) akan
              ikut dimasukkan ke dalam paket ZIP dan keluar dari browser ini.
            </p>
          )}
        </div>
      </section>

      {/* Grid kartu unduhan terpisah */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Hasil prediksi terakhir */}
        <section className="rounded-panel border border-garis bg-panel p-5">
          <h3 className="m-0 text-[15px] font-semibold text-teks">
            Hasil prediksi terakhir (CSV aman)
          </h3>
          {hasilPrediksiMemori ? (
            <>
              <p className="mt-1.5 mb-3 text-[13px] text-redup">
                Tersedia di memori sesi ini untuk{" "}
                <strong className="text-teks">
                  {hasilPrediksiMemori.jumlahBaris.toLocaleString("id-ID")} baris
                </strong>
                . Diekspor lewat{" "}
                <code className="font-mono text-teks">csv_aman</code> dengan
                BOM UTF-8 dan memuat data asli.
              </p>
              <button
                type="button"
                data-testid="tombol-unduh-prediksi-memori"
                disabled={sedangProses}
                onClick={onUnduhHasilPrediksi}
                className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
              >
                Unduh hasil prediksi CSV
              </button>
            </>
          ) : (
            <p
              data-testid="info-prediksi-memori-kosong"
              className="mt-1.5 mb-0 text-[13px] text-redup"
            >
              Belum ada hasil prediksi CSV di memori sesi ini (hasil prediksi
              tidak disimpan di penyimpanan browser dan hilang saat halaman
              dimuat ulang). Jalankan prediksi CSV di{" "}
              <Link
                href={`/proyek/${proyekId}/prediksi`}
                className="font-semibold text-teks underline"
              >
                halaman Prediksi
              </Link>
              .
            </p>
          )}
        </section>

        {/* Model joblib */}
        <section className="rounded-panel border border-garis bg-panel p-5">
          <h3 className="m-0 text-[15px] font-semibold text-teks">
            Model (model.joblib)
          </h3>
          <p className="mt-1.5 mb-2 text-[13px] text-redup">
            Dilatih di browser dengan Pyodide {VERSI_PYODIDE}, pandas 3.0.2,
            scikit-learn 1.8.0, joblib 1.5.3, racik_mesin v
            {eksperimen.versiMesin}.
            {modelLokal
              ? ` Ukuran: ${formatUkuranByte(modelLokal.ukuranByte)}.`
              : ""}
          </p>
          <p
            data-testid="peringatan-keamanan-joblib"
            className="mt-0 mb-3 rounded-isi border border-awas bg-naik px-3 py-2 text-[12px] text-awas"
          >
            Berkas joblib bisa menjalankan kode saat dibuka di Python. Buka
            hanya berkas dari sumber yang kamu percaya. Pemeriksaan SHA-256
            sebelum unduh hanya mendeteksi berkas yang rusak atau berubah.
          </p>
          {modelLokal ? (
            <button
              type="button"
              data-testid="tombol-unduh-model-joblib"
              disabled={sedangProses}
              onClick={() => void onUnduhModelJoblib()}
              className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
            >
              Unduh model.joblib
            </button>
          ) : (
            <p className="m-0 text-[12px] text-redup">
              Model tidak tersimpan di browser ini.{" "}
              <Link
                href={`/proyek/${proyekId}/model`}
                className="font-semibold text-teks underline"
              >
                Latih ulang di Latih model
              </Link>
              .
            </p>
          )}
        </section>

        {/* Notebook */}
        <section className="rounded-panel border border-garis bg-panel p-5">
          <h3 className="m-0 text-[15px] font-semibold text-teks">
            Notebook eksperimen (.ipynb)
          </h3>
          <p className="mt-1.5 mb-3 text-[13px] text-redup">
            Memakai nama berkas data, tanda desimal, daftar algoritma, dan
            konfigurasi pembagian data dari eksperimen ini agar pelatihan bisa
            diulang di Python desktop.
          </p>
          <button
            type="button"
            data-testid="tombol-unduh-notebook"
            disabled={sedangProses}
            onClick={() => void onUnduhNotebook()}
            className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
          >
            Unduh eksperimen.ipynb
          </button>
        </section>

        {/* Kartu model HTML */}
        <section className="rounded-panel border border-garis bg-panel p-5">
          <h3 className="m-0 text-[15px] font-semibold text-teks">
            Kartu model (HTML)
          </h3>
          <p className="mt-1.5 mb-3 text-[13px] text-redup">
            Ringkasan metrik uji, perbandingan algoritma, pengaruh fitur, dan
            batasan model. Diunduh sebagai berkas HTML terpisah untuk dibuka di
            browser atau dicetak ke PDF.
          </p>
          <button
            type="button"
            data-testid="tombol-unduh-kartu-model"
            disabled={sedangProses}
            onClick={() => void onUnduhKartuModel()}
            className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
          >
            Unduh kartu_model.html
          </button>
        </section>

        {/* Data bersih CSV aman */}
        <section className="rounded-panel border border-garis bg-panel p-5 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="m-0 text-[15px] font-semibold text-teks">
                Data latih versi {eksperimen.datasetVersi} (CSV aman)
              </h3>
              <p className="mt-1 mb-0 text-[13px] text-redup">
                {versiDataCocok
                  ? `Berkas ${versiDataCocok.namaFile} (${versiDataCocok.profil.baris.toLocaleString("id-ID")} baris) diekspor aman dari formula Excel dengan BOM UTF-8.`
                  : "Versi data latih ini sudah dihapus atau tidak tersimpan di browser ini."}
              </p>
            </div>
            <button
              type="button"
              data-testid="tombol-unduh-data-csv"
              disabled={sedangProses || !versiDataCocok}
              onClick={() => void onUnduhDataCsv()}
              className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:bg-sorot disabled:opacity-50"
            >
              Unduh data CSV aman
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
