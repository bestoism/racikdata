"use client";

import Link from "next/link";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import {
  formatSkor,
  formatUkuranByte,
  labelAlgoritma,
  nilaiMaePositif,
} from "@/lib/model/penjelasan";
import type {
  EksperimenRekaman,
  KontrakRekaman,
  ModelLokalRekaman,
} from "@/lib/penyimpanan/indexeddb";

interface PropsPilihEksperimenModel {
  proyekId: string;
  daftarEksperimen: EksperimenRekaman[];
  petaModelLokal: Map<string, ModelLokalRekaman>;
  eksperimenDipilihId: string;
  onPilihEksperimen: (id: string) => void;
  eksperimenDipilih: EksperimenRekaman | null;
  modelLokalDipilih: ModelLokalRekaman | null;
  kontrakEksperimen: KontrakRekaman | null;
  kontrakTercatatTapiHilang: boolean;
  kontrakAktif: KontrakRekaman | null;
  galatVerifikasiModel: string;
  versiMesinSekarang: string;
  sedangProses: boolean;
}

export function PilihEksperimenModel({
  proyekId,
  daftarEksperimen,
  petaModelLokal,
  eksperimenDipilihId,
  onPilihEksperimen,
  eksperimenDipilih,
  modelLokalDipilih,
  kontrakEksperimen,
  kontrakTercatatTapiHilang,
  kontrakAktif,
  galatVerifikasiModel,
  versiMesinSekarang,
  sedangProses,
}: PropsPilihEksperimenModel) {
  const versiSaatIni = versiMesinSekarang || VERSI_MESIN_AWAL;
  const bedaVersiMesin =
    eksperimenDipilih !== null &&
    Boolean(versiSaatIni) &&
    eksperimenDipilih.versiMesin !== versiSaatIni;

  const bedaKontrakAktif =
    kontrakEksperimen !== null &&
    kontrakAktif !== null &&
    kontrakAktif.id !== kontrakEksperimen.id;

  const peringatanMesin = eksperimenDipilih?.hasil.peringatan ?? [];

  return (
    <section className="rounded-panel border border-garis bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[16px] font-semibold text-teks">
            1. Pilih model eksperimen
          </h2>
          <p className="mt-1 mb-0 text-[13px] text-redup">
            Hanya model yang dilatih dan tersimpan di browser ini yang bisa
            dipakai untuk prediksi. Unggah berkas joblib atau pickle tidak
            disediakan demi keamanan.
          </p>
        </div>
        <Link
          href={`/proyek/${proyekId}/model`}
          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[12px] font-medium text-teks no-underline hover:bg-sorot"
        >
          Ke Latih model
        </Link>
      </div>

      <div className="mt-4">
        <label
          htmlFor="pilih-eksperimen-prediksi"
          className="mb-1.5 block text-[12px] font-medium text-redup"
        >
          Eksperimen
        </label>
        <select
          id="pilih-eksperimen-prediksi"
          data-testid="pilih-eksperimen-prediksi"
          value={eksperimenDipilihId}
          disabled={sedangProses}
          onChange={(e) => onPilihEksperimen(e.target.value)}
          className="w-full max-w-full rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
        >
          {daftarEksperimen.map((e) => {
            const adaModel = petaModelLokal.has(e.id);
            const skorUtama =
              e.tugas === "klasifikasi"
                ? `F1 uji ${formatSkor(e.hasil.uji.f1_makro ?? 0)}`
                : `MAE uji ${formatSkor(nilaiMaePositif(e.hasil.uji.mae ?? 0))}`;
            return (
              <option key={e.id} value={e.id}>
                {e.nama} ({labelAlgoritma(e.hasil.pemenang)}, {skorUtama}){" "}
                {adaModel ? "[model siap]" : "[hanya metadata]"}
              </option>
            );
          })}
        </select>
      </div>

      {eksperimenDipilih && (
        <div className="mt-4 grid gap-3">
          <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[12px] text-redup">
            <span>
              Target:{" "}
              <strong className="text-teks">{eksperimenDipilih.target}</strong>
            </span>
            <span>
              Pemenang:{" "}
              <strong className="text-teks">
                {labelAlgoritma(eksperimenDipilih.hasil.pemenang)}
              </strong>
            </span>
            <span>
              Data:{" "}
              <strong className="text-teks">
                Versi {eksperimenDipilih.datasetVersi} (
                {eksperimenDipilih.datasetNama})
              </strong>
            </span>
            <span>
              Mesin:{" "}
              <strong className="text-teks">
                v{eksperimenDipilih.versiMesin}
              </strong>
            </span>
            {modelLokalDipilih && (
              <span>
                Ukuran model:{" "}
                <strong className="text-teks">
                  {formatUkuranByte(modelLokalDipilih.ukuranByte)}
                </strong>
              </span>
            )}
          </div>

          {!modelLokalDipilih && (
            <div
              data-testid="info-hanya-metadata"
              role="alert"
              className="rounded-isi border border-awas bg-naik px-3.5 py-3 text-[13px] text-awas"
            >
              Eksperimen ini hanya memiliki metadata di proyek ini; berkas
              modelnya tidak tersimpan di browser ini. Silakan{" "}
              <Link
                href={`/proyek/${proyekId}/model`}
                className="font-semibold text-teks underline"
              >
                latih ulang model di browser ini
              </Link>{" "}
              untuk membuat prediksi.
            </div>
          )}

          {galatVerifikasiModel && (
            <div
              data-testid="galat-verifikasi-model"
              role="alert"
              className="rounded-isi border border-buruk bg-naik px-3.5 py-3 text-[13px] text-buruk"
            >
              {galatVerifikasiModel}{" "}
              <span className="text-redup">
                Catatan: pemeriksaan SHA-256 hanya mendeteksi berkas yang rusak
                atau berubah di penyimpanan browser.
              </span>
            </div>
          )}

          {bedaVersiMesin && (
            <div
              data-testid="info-beda-versi-mesin-prediksi"
              className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              Eksperimen ini dilatih dengan mesin v
              {eksperimenDipilih.versiMesin}, sedangkan mesin saat ini v
              {versiSaatIni}. Hasil bisa sedikit berbeda jika pustaka berubah.
            </div>
          )}

          {peringatanMesin.length > 0 && (
            <div
              data-testid="peringatan-model-prediksi"
              className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              <strong className="block text-teks">
                Peringatan kualitas model:
              </strong>
              <ul className="mt-1 mb-0 list-disc pl-4">
                {peringatanMesin.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            </div>
          )}

          {eksperimenDipilih.kolomBocorDipakai.length > 0 && (
            <div className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas">
              Model ini melatih dengan kolom berpotensi bocor:{" "}
              <strong>{eksperimenDipilih.kolomBocorDipakai.join(", ")}</strong>.
              Prediksi pada data baru bisa kurang andal.
            </div>
          )}

          {kontrakEksperimen ? (
            <div
              data-testid="info-kontrak-eksperimen"
              className="rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[12px] text-redup"
            >
              Kontrak pemeriksaan data baru:{" "}
              <strong className="text-teks">
                {kontrakEksperimen.nama} v{kontrakEksperimen.versi}
              </strong>{" "}
              (kontrak yang tercatat saat pelatihan).
              {bedaKontrakAktif && kontrakAktif && (
                <span
                  data-testid="info-kontrak-berbeda"
                  className="mt-1 block text-awas"
                >
                  Kontrak aktif proyek saat ini adalah {kontrakAktif.nama} v
                  {kontrakAktif.versi}, berbeda dari kontrak eksperimen ini.
                  Prediksi tetap memakai kontrak milik eksperimen.
                </span>
              )}
            </div>
          ) : kontrakTercatatTapiHilang ? (
            <div
              data-testid="peringatan-kontrak-hilang"
              className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              Kontrak yang tercatat saat pelatihan (
              {eksperimenDipilih.kontrakNama ?? "tidak bernama"} v
              {eksperimenDipilih.kontrakVersi ?? "-"}) tidak lagi tersedia di
              proyek ini. Prediksi tetap bisa dilanjutkan tanpa gerbang kontrak
              (kontrak aktif saat ini tidak dipakai secara diam-diam).
            </div>
          ) : (
            <div
              data-testid="peringatan-tanpa-kontrak"
              className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              Eksperimen ini dilatih tanpa kontrak data. Data baru akan langsung
              diprediksi tanpa gerbang validasi kontrak.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
