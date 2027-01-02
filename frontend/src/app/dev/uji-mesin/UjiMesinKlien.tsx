"use client";

import { useEffect, useRef, useState } from "react";
import { KlienMesin } from "@/lib/mesin/klien";
import { ALGORITMA_KLASIFIKASI } from "@/lib/mesin/konstanta";
import {
  GalatMesin,
  type HasilLatih,
  type HasilMuat,
  type HasilProfil,
  type ProgresWorker,
} from "@/lib/mesin/tipe";

const BUANG_CONTOH = ["id_pelanggan", "tanggal_daftar", "alasan_berhenti"];

export function UjiMesinKlien() {
  const klienRef = useRef<KlienMesin | null>(null);
  const berkasRef = useRef<File | null>(null);
  const waktuKlikBatalRef = useRef<number | null>(null);

  const [namaBerkas, setNamaBerkas] = useState<string>("");
  const [status, setStatus] = useState<string>("siap");
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [hasilMuat, setHasilMuat] = useState<HasilMuat | null>(null);
  const [hasilLatih, setHasilLatih] = useState<HasilLatih | null>(null);
  const [hasilProfil, setHasilProfil] = useState<HasilProfil | null>(null);
  const [hasilResepTeks, setHasilResepTeks] = useState<string>("");
  const [galatKode, setGalatKode] = useState<string>("");
  const [galatPesan, setGalatPesan] = useState<string>("");
  const [waktuBatalMs, setWaktuBatalMs] = useState<number | null>(null);
  const [statusAntrean, setStatusAntrean] = useState<string>("");

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
    };
  }, []);

  function ambilKlien(): KlienMesin {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }

  function catatGalat(err: unknown): void {
    if (err instanceof GalatMesin) {
      setGalatKode(err.kode);
      setGalatPesan(err.message);
      if (err.kode === "dibatalkan") {
        setStatus("dibatalkan");
        if (waktuKlikBatalRef.current !== null) {
          setWaktuBatalMs(
            Math.max(0, Math.round(performance.now() - waktuKlikBatalRef.current)),
          );
          waktuKlikBatalRef.current = null;
        }
      } else {
        setStatus("gagal");
      }
      return;
    }
    setGalatKode("galat_mesin");
    setGalatPesan("Terjadi kesalahan yang tidak diketahui.");
    setStatus("gagal");
  }

  async function muatMesin(): Promise<void> {
    setGalatKode("");
    setGalatPesan("");
    setStatus("memuat");
    setProgres({ tahap: "muat", pesan: "Menyiapkan worker..." });

    try {
      const klien = ambilKlien();
      const hasil = await klien.muat((p) => setProgres(p));
      setHasilMuat(hasil);
      setStatus("siap");
    } catch (err) {
      catatGalat(err);
    }
  }

  async function latihContoh(): Promise<void> {
    const berkas = berkasRef.current;
    if (!berkas) {
      setGalatKode("data_tidak_sah");
      setGalatPesan("Pilih berkas CSV terlebih dahulu.");
      setStatus("gagal");
      return;
    }

    setGalatKode("");
    setGalatPesan("");
    setHasilLatih(null);
    setWaktuBatalMs(null);
    setStatus("melatih");
    setProgres(null);

    try {
      const klien = ambilKlien();
      if (!klien.siap) {
        const info = await klien.muat((p) => setProgres(p));
        setHasilMuat(info);
      }
      if (!klien.punyaData) {
        await klien.baca(berkas);
      }

      const hasil = await klien.latih(
        {
          target: "berhenti",
          tugas: "klasifikasi",
          algoritma: [...ALGORITMA_KLASIFIKASI],
          cfg: {
            porsi_uji: 0.2,
            lipatan: 5,
            buang: BUANG_CONTOH,
          },
        },
        (p) => setProgres(p),
      );
      setHasilLatih(hasil);
      setStatus("selesai");
    } catch (err) {
      catatGalat(err);
    }
  }

  function antreProfil(): void {
    setStatusAntrean("mengantre");
    const klien = ambilKlien();
    klien
      .profil()
      .then((hasil) => {
        setHasilProfil(hasil);
        setStatusAntrean("selesai");
      })
      .catch((err) => {
        if (err instanceof GalatMesin) {
          setStatusAntrean(err.kode);
        } else {
          setStatusAntrean("gagal");
        }
      });
  }

  async function profilUlang(): Promise<void> {
    const berkas = berkasRef.current;
    if (!berkas) {
      setGalatKode("data_tidak_sah");
      setGalatPesan("Pilih berkas CSV terlebih dahulu.");
      setStatus("gagal");
      return;
    }

    setGalatKode("");
    setGalatPesan("");
    setHasilProfil(null);
    setStatus("memuat");

    try {
      const klien = ambilKlien();
      if (!klien.siap) {
        const info = await klien.muat((p) => setProgres(p));
        setHasilMuat(info);
      }
      if (!klien.punyaData) {
        await klien.baca(berkas);
      }
      const profil = await klien.profil();
      setHasilProfil(profil);
      setStatus("selesai");
    } catch (err) {
      catatGalat(err);
    }
  }

  async function ujiTerapkanResep(): Promise<void> {
    const berkas = berkasRef.current;
    if (!berkas) {
      setGalatKode("data_tidak_sah");
      setGalatPesan("Pilih berkas CSV terlebih dahulu.");
      setStatus("gagal");
      return;
    }

    setGalatKode("");
    setGalatPesan("");
    setHasilResepTeks("");
    try {
      const klien = ambilKlien();
      if (!klien.siap) {
        const info = await klien.muat((p) => setProgres(p));
        setHasilMuat(info);
      }
      if (!klien.punyaData) {
        await klien.baca(berkas);
      }
      const hasil = await klien.terapkanResep(
        [{ jenis: "rapikan_spasi", kolom: null }],
        "pratinjau",
      );
      const selBerubah = hasil.laporan[0]?.sel_berubah ?? 0;
      setHasilResepTeks(`${hasil.baris} baris, ${selBerubah} sel berubah`);
    } catch (err) {
      catatGalat(err);
    }
  }

  function batalkanPekerjaan(): void {
    waktuKlikBatalRef.current = performance.now();
    ambilKlien().batal();
  }

  return (
    <section aria-labelledby="judul-uji-mesin">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="judul-uji-mesin"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Uji mesin browser
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            Halaman khusus pengembangan untuk menguji Web Worker Pyodide 314.0.8,
            paket racik_mesin, progres, pembatalan, dan pemulihan worker.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="tombol-muat"
            onClick={() => void muatMesin()}
            className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047]"
          >
            Muat mesin
          </button>
          <button
            type="button"
            data-testid="tombol-latih"
            onClick={() => void latihContoh()}
            className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95"
          >
            Latih contoh
          </button>
          <button
            type="button"
            data-testid="tombol-batal"
            onClick={batalkanPekerjaan}
            className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-buruk hover:border-[#4a5047]"
          >
            Batalkan
          </button>
        </div>
      </header>

      <div className="grid gap-3">
        <div className="rounded-panel bg-panel p-[18px]">
          <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
            Berkas dan kendali uji
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <label className="grid gap-1 text-[13px] text-redup">
              <span>Pilih berkas CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                data-testid="input-csv"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  berkasRef.current = file;
                  setNamaBerkas(file ? file.name : "");
                }}
                className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
              />
            </label>

            <button
              type="button"
              data-testid="tombol-antre-profil"
              onClick={antreProfil}
              className="rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] font-medium text-teks hover:border-[#4a5047]"
            >
              Antre profil
            </button>

            <button
              type="button"
              data-testid="tombol-profil"
              onClick={() => void profilUlang()}
              className="rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] font-medium text-teks hover:border-[#4a5047]"
            >
              Uji profil ulang
            </button>

            <button
              type="button"
              data-testid="tombol-resep"
              onClick={() => void ujiTerapkanResep()}
              className="rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] font-medium text-teks hover:border-[#4a5047]"
            >
              Uji terapkanResep
            </button>
          </div>

          <div className="mt-4 grid gap-2 rounded-isi border border-garis bg-naik p-3 text-[13px]">
            <div>
              <span className="text-redup">Berkas dipilih: </span>
              <span data-testid="nama-berkas">
                {namaBerkas || "Belum ada berkas"}
              </span>
            </div>
            <div>
              <span className="text-redup">Status mesin: </span>
              <span data-testid="status-mesin">{status}</span>
            </div>
            <div>
              <span className="text-redup">Progres: </span>
              <span data-testid="progres-teks">
                {progres ? progres.pesan : "Belum berjalan"}
              </span>
            </div>
            {progres?.tahap === "latih" && (
              <div data-testid="progres-latih" className="text-lime">
                {progres.pesan}
              </div>
            )}
            {waktuBatalMs !== null && (
              <div>
                <span className="text-redup">Waktu batal (ms): </span>
                <span data-testid="waktu-batal">{waktuBatalMs}</span>
              </div>
            )}
            {statusAntrean && (
              <div>
                <span className="text-redup">Status pekerjaan antre: </span>
                <span data-testid="status-antrean">{statusAntrean}</span>
              </div>
            )}
            {galatKode && (
              <div className="text-buruk">
                <span data-testid="galat-kode">{galatKode}</span>:{" "}
                <span data-testid="galat-pesan">{galatPesan}</span>
              </div>
            )}
            {hasilResepTeks && (
              <div>
                <span className="text-redup">Hasil terapkanResep: </span>
                <span data-testid="hasil-resep">{hasilResepTeks}</span>
              </div>
            )}
          </div>
        </div>

        {hasilMuat && (
          <div className="rounded-panel bg-panel p-[18px]">
            <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
              Versi pustaka di browser
            </h2>
            <dl className="m-0 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-3">
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">Pyodide</dt>
                <dd data-testid="versi-pyodide" className="m-0 font-medium">
                  {hasilMuat.versi.pyodide}
                </dd>
              </div>
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">pandas</dt>
                <dd data-testid="versi-pandas" className="m-0 font-medium">
                  {hasilMuat.versi.pandas}
                </dd>
              </div>
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">scikit-learn</dt>
                <dd data-testid="versi-sklearn" className="m-0 font-medium">
                  {hasilMuat.versi.scikit_learn}
                </dd>
              </div>
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">joblib</dt>
                <dd data-testid="versi-joblib" className="m-0 font-medium">
                  {hasilMuat.versi.joblib}
                </dd>
              </div>
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">racik_mesin</dt>
                <dd data-testid="versi-racik-mesin" className="m-0 font-medium">
                  {hasilMuat.versi.racik_mesin}
                </dd>
              </div>
              <div className="rounded-isi bg-naik p-2.5">
                <dt className="text-redup">Waktu muat (ms)</dt>
                <dd data-testid="waktu-muat" className="m-0 font-medium">
                  {hasilMuat.waktu_muat_ms}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {hasilLatih && (
          <div className="rounded-panel bg-panel p-[18px]">
            <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
              Hasil pelatihan
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-isi bg-naik p-3">
                <div className="text-[12px] text-redup">Pemenang</div>
                <div
                  data-testid="hasil-pemenang"
                  className="text-[18px] font-semibold text-lime"
                >
                  {hasilLatih.pemenang}
                </div>
              </div>
              <div className="rounded-isi bg-naik p-3">
                <div className="text-[12px] text-redup">F1 makro uji</div>
                <div
                  data-testid="hasil-f1-uji"
                  className="text-[22px] font-semibold text-teks"
                >
                  {hasilLatih.uji.f1_makro.toFixed(6)}
                </div>
              </div>
              <div className="rounded-isi bg-naik p-3">
                <div className="text-[12px] text-redup">F1 makro dasar</div>
                <div
                  data-testid="hasil-f1-dasar"
                  className="text-[22px] font-semibold text-teks"
                >
                  {hasilLatih.uji_dasar.f1_makro.toFixed(6)}
                </div>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table
                data-testid="tabel-papan"
                className="w-full border-collapse text-[13px]"
              >
                <thead>
                  <tr className="border-b border-garis text-left text-redup">
                    <th className="px-2 py-2 font-medium">Algoritma</th>
                    <th className="px-2 py-2 text-right font-medium">
                      Rata-rata CV
                    </th>
                    <th className="px-2 py-2 text-right font-medium">
                      Simpangan
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {hasilLatih.papan.map((baris) => (
                    <tr
                      key={baris.algoritma}
                      data-testid={`skor-${baris.algoritma}`}
                      className="border-b border-garis last:border-0"
                    >
                      <td className="px-2 py-2 text-teks">{baris.algoritma}</td>
                      <td className="px-2 py-2 text-right text-teks">
                        {baris.rata_rata.toFixed(6)}
                      </td>
                      <td className="px-2 py-2 text-right text-redup">
                        {baris.simpangan.toFixed(6)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {hasilProfil && (
          <div className="rounded-panel bg-panel p-[18px]">
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Hasil profil ulang
            </h2>
            <p data-testid="hasil-profil" className="m-0 text-[14px] text-teks">
              {hasilProfil.baris} baris, {hasilProfil.jumlah_kolom} kolom
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
