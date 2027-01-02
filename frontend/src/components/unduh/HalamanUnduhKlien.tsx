"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { KartuUnduhanEksperimen } from "@/components/unduh/KartuUnduhanEksperimen";
import { adalahUuid } from "@/lib/auth/tujuan";
import { KlienMesin } from "@/lib/mesin/klien";
import { GalatMesin, type ProgresWorker } from "@/lib/mesin/tipe";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import { labelAlgoritma } from "@/lib/model/penjelasan";
import {
  daftarEksperimenLokal,
  daftarModelLokal,
  daftarVersi,
  type EksperimenRekaman,
  type ModelLokalRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import {
  ambilDesimalEksperimen,
  bersihkanNamaFileUnduh,
  buatInfoKartuModel,
  namaFileDataUntukPaket,
  unduhBlobAman,
  unduhCsvDenganBom,
  verifikasiSha256Model,
} from "@/lib/prediksi/bantu";
import { ambilHasilPrediksiMemori } from "@/lib/prediksi/memori";
import {
  ambilDaftarEksperimenCloud,
  cloudKeEksperimenRekaman,
} from "@/lib/supabase/eksperimen";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  ambilDatasetProyekCloud,
  ambilProyekById,
  type ProyekCloud,
} from "@/lib/supabase/proyek";

interface PropsHalamanUnduhKlien {
  proyekId: string;
}

export function HalamanUnduhKlien({ proyekId }: PropsHalamanUnduhKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const generasiRef = useRef<number>(0);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] = useState(false);

  const [daftarVersiData, setDaftarVersiData] = useState<VersiDataset[]>([]);
  const [daftarEksperimen, setDaftarEksperimen] = useState<
    EksperimenRekaman[]
  >([]);
  const [daftarModel, setDaftarModel] = useState<ModelLokalRekaman[]>([]);
  const [eksperimenDipilihId, setEksperimenDipilihId] = useState<string>("");
  const [sertakanDataLatih, setSertakanDataLatih] = useState<boolean>(false);
  const [versiMesinWorker, setVersiMesinWorker] =
    useState<string>(VERSI_MESIN_AWAL);

  const [memuatAwal, setMemuatAwal] = useState<boolean>(true);
  const [sedangProses, setSedangProses] = useState<boolean>(false);
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [galat, setGalat] = useState<string>("");
  const [info, setInfo] = useState<string>("");

  const petaModelLokal = useMemo(
    () => new Map(daftarModel.map((m) => [m.eksperimenId, m])),
    [daftarModel],
  );

  const eksperimenDipilih = useMemo(
    () => daftarEksperimen.find((e) => e.id === eksperimenDipilihId) ?? null,
    [daftarEksperimen, eksperimenDipilihId],
  );

  const modelLokalDipilih = useMemo(
    () =>
      eksperimenDipilih
        ? (petaModelLokal.get(eksperimenDipilih.id) ?? null)
        : null,
    [eksperimenDipilih, petaModelLokal],
  );

  const versiDataCocok = useMemo(() => {
    if (!eksperimenDipilih) {
      return null;
    }
    return (
      daftarVersiData.find(
        (v) =>
          v.id === eksperimenDipilih.datasetId ||
          (eksperimenDipilih.datasetCloudId &&
            v.datasetCloudId === eksperimenDipilih.datasetCloudId) ||
          v.sha256 === eksperimenDipilih.datasetSha256,
      ) ?? null
    );
  }, [eksperimenDipilih, daftarVersiData]);

  const hasilPrediksiMemori = useMemo(() => {
    if (!eksperimenDipilih) {
      return null;
    }
    return ambilHasilPrediksiMemori(pemilikId, proyekId, eksperimenDipilih.id);
  }, [pemilikId, proyekId, eksperimenDipilih]);

  const pastikanKlien = useCallback((): KlienMesin => {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }, []);

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      generasiRef.current += 1;
      klienRef.current?.tutup();
      klienRef.current = null;
      Promise.resolve().then(() => {
        setSertakanDataLatih(false);
        setGalat("");
        setInfo("");
      });
    }
  }, [pemilikId]);

  useEffect(() => {
    if (memuatAuth) {
      return;
    }
    let batal = false;

    const muatSemua = async () => {
      await Promise.resolve();
      if (batal) {
        return;
      }
      setMemuatAwal(true);
      setProyekTidakDitemukan(false);
      setGalat("");
      try {
        const klienSb = pengguna ? ambilKlienSupabase() : null;
        if (pengguna && klienSb) {
          if (!adalahUuid(proyekId)) {
            if (!batal) {
              setProyekTidakDitemukan(true);
              setMemuatAwal(false);
            }
            return;
          }
          const proyek = await ambilProyekById(klienSb, proyekId);
          if (!proyek) {
            if (!batal) {
              setProyekTidakDitemukan(true);
              setMemuatAwal(false);
            }
            return;
          }
          if (!batal) {
            setProyekCloud(proyek);
          }

          const [versiLokal, dsCloud, eksCloud, eksLokal, modelLokal] =
            await Promise.all([
              daftarVersi(pemilikId, proyekId),
              ambilDatasetProyekCloud(klienSb, proyekId),
              ambilDaftarEksperimenCloud(klienSb, proyekId),
              daftarEksperimenLokal(pemilikId, proyekId),
              daftarModelLokal(pemilikId, proyekId),
            ]);

          const petaCloud = new Map(dsCloud.map((d) => [d.id, d]));
          const petaLokalEks = new Map(eksLokal.map((e) => [e.id, e]));
          const petaModel = new Map(modelLokal.map((m) => [m.eksperimenId, m]));

          const gabunganEks: EksperimenRekaman[] = eksCloud.map((row) => {
            const ds = petaCloud.get(row.dataset_id);
            const lokal = petaLokalEks.get(row.id);
            const modelAda = petaModel.get(row.id);
            const rek = cloudKeEksperimenRekaman(pemilikId, row, {
              tersimpan: Boolean(modelAda),
              ukuranByte: modelAda?.ukuranByte ?? null,
            });
            return {
              ...rek,
              datasetNama: ds?.nama ?? rek.datasetNama,
              datasetVersi: ds?.versi ?? rek.datasetVersi,
              datasetSha256: ds?.sidik_sha256 ?? rek.datasetSha256,
              datasetDesimal: lokal?.datasetDesimal ?? rek.datasetDesimal,
              kontrakId: lokal?.kontrakId ?? rek.kontrakId,
              hasil: lokal?.hasil ?? rek.hasil,
            };
          });
          for (const lokal of eksLokal) {
            if (!gabunganEks.some((g) => g.id === lokal.id)) {
              const modelAda = petaModel.get(lokal.id);
              gabunganEks.push({
                ...lokal,
                modelTersimpan: Boolean(modelAda),
                modelUkuranByte: modelAda?.ukuranByte ?? lokal.modelUkuranByte,
              });
            }
          }
          gabunganEks.sort((a, b) => b.dibuat.localeCompare(a.dibuat));

          if (!batal) {
            setDaftarVersiData(versiLokal);
            setDaftarEksperimen(gabunganEks);
            setDaftarModel(modelLokal);
            setEksperimenDipilihId((prev) => {
              if (prev && gabunganEks.some((e) => e.id === prev)) {
                return prev;
              }
              const siapLokal = gabunganEks.find((e) => petaModel.has(e.id));
              return siapLokal?.id ?? gabunganEks[0]?.id ?? "";
            });
            setMemuatAwal(false);
          }
        } else {
          const [versiLokal, eksLokal, modelLokal] = await Promise.all([
            daftarVersi(pemilikId, proyekId),
            daftarEksperimenLokal(pemilikId, proyekId),
            daftarModelLokal(pemilikId, proyekId),
          ]);
          const petaModel = new Map(modelLokal.map((m) => [m.eksperimenId, m]));
          const terurut = [...eksLokal]
            .map((e) => {
              const modelAda = petaModel.get(e.id);
              return {
                ...e,
                modelTersimpan: Boolean(modelAda),
                modelUkuranByte: modelAda?.ukuranByte ?? e.modelUkuranByte,
              };
            })
            .sort((a, b) => b.dibuat.localeCompare(a.dibuat));

          if (!batal) {
            setProyekCloud(null);
            setDaftarVersiData(versiLokal);
            setDaftarEksperimen(terurut);
            setDaftarModel(modelLokal);
            setEksperimenDipilihId((prev) => {
              if (prev && terurut.some((e) => e.id === prev)) {
                return prev;
              }
              const siapLokal = terurut.find((e) => petaModel.has(e.id));
              return siapLokal?.id ?? terurut[0]?.id ?? "";
            });
            setMemuatAwal(false);
          }
        }
      } catch (err) {
        if (!batal) {
          setGalat(
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar berkas untuk diunduh.",
          );
          setMemuatAwal(false);
        }
      }
    };

    void muatSemua();
    return () => {
      batal = true;
    };
  }, [memuatAuth, pengguna, pemilikId, proyekId]);

  const pastikanMesinSiap = async (gen: number): Promise<string> => {
    const klien = pastikanKlien();
    if (!klien.siap) {
      const resMuat = await klien.muat((p) => {
        if (gen === generasiRef.current) {
          setProgres(p);
        }
      });
      if (gen === generasiRef.current) {
        setVersiMesinWorker(resMuat.versi.racik_mesin);
      }
      return resMuat.versi.racik_mesin;
    }
    return versiMesinWorker || VERSI_MESIN_AWAL;
  };

  const handleUnduhHasilPrediksi = () => {
    if (!eksperimenDipilih || !hasilPrediksiMemori) {
      return;
    }
    const slug = bersihkanNamaFileUnduh(eksperimenDipilih.nama, "model");
    unduhCsvDenganBom(hasilPrediksiMemori.csvAman, `prediksi-${slug}.csv`);
    setInfo("Hasil prediksi CSV mulai diunduh.");
  };

  const handleUnduhDataCsv = async () => {
    if (!versiDataCocok) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;
    setSedangProses(true);
    setGalat("");
    setInfo("");

    try {
      await pastikanMesinSiap(gen);
      if (gen !== generasiRef.current) {
        return;
      }
      const klien = pastikanKlien();
      await klien.baca(versiDataCocok.bytes, versiDataCocok.desimal);
      const res = await klien.ekspor({ jenis: "csv" });
      if (gen !== generasiRef.current || res.jenis !== "csv") {
        return;
      }
      const slug = bersihkanNamaFileUnduh(versiDataCocok.namaFile, "data");
      unduhCsvDenganBom(res.teks, `${slug}-v${versiDataCocok.nomor}.csv`);
      setInfo("Berkas data CSV aman mulai diunduh.");
    } catch (err) {
      if (gen === generasiRef.current) {
        setGalat(
          err instanceof Error ? err.message : "Gagal mengekspor data CSV.",
        );
      }
    } finally {
      if (gen === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  };

  const handleUnduhModelJoblib = async () => {
    if (
      !eksperimenDipilih ||
      !modelLokalDipilih ||
      modelLokalDipilih.eksperimenId !== eksperimenDipilih.id
    ) {
      return;
    }
    setGalat("");
    setInfo("");
    const cek = await verifikasiSha256Model(modelLokalDipilih);
    if (!cek.sah) {
      setGalat(cek.pesan);
      return;
    }
    const slug = bersihkanNamaFileUnduh(eksperimenDipilih.nama, "model");
    const blob = new Blob([modelLokalDipilih.bytes], {
      type: "application/octet-stream",
    });
    unduhBlobAman(blob, `model-${slug}.joblib`);
    setInfo("Berkas model.joblib mulai diunduh.");
  };

  const handleUnduhNotebook = async () => {
    if (!eksperimenDipilih) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;
    setSedangProses(true);
    setGalat("");
    setInfo("");

    try {
      await pastikanMesinSiap(gen);
      if (gen !== generasiRef.current) {
        return;
      }
      const desimal = ambilDesimalEksperimen(
        eksperimenDipilih,
        daftarVersiData,
      );
      const namaData = namaFileDataUntukPaket(eksperimenDipilih.datasetNama);
      const res = await pastikanKlien().ekspor({
        jenis: "notebook",
        nama_file: namaData,
        target: eksperimenDipilih.target,
        tugas: eksperimenDipilih.tugas,
        algoritma:
          eksperimenDipilih.algoritma.length > 0
            ? eksperimenDipilih.algoritma
            : eksperimenDipilih.hasil.papan
                .map((p) => p.algoritma)
                .filter((a) => a !== "dasar"),
        cfg: eksperimenDipilih.konfigurasi,
        desimal,
      });
      if (gen !== generasiRef.current || res.jenis !== "notebook") {
        return;
      }
      const slug = bersihkanNamaFileUnduh(eksperimenDipilih.nama, "eksperimen");
      unduhBlobAman(
        new Blob([res.teks], { type: "application/x-ipynb+json;charset=utf-8" }),
        `eksperimen-${slug}.ipynb`,
      );
      setInfo("Notebook eksperimen mulai diunduh.");
    } catch (err) {
      if (gen === generasiRef.current) {
        setGalat(
          err instanceof Error ? err.message : "Gagal membuat notebook.",
        );
      }
    } finally {
      if (gen === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  };

  const handleUnduhKartuModel = async () => {
    if (!eksperimenDipilih) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;
    setSedangProses(true);
    setGalat("");
    setInfo("");

    try {
      const versiSekarang = await pastikanMesinSiap(gen);
      if (gen !== generasiRef.current) {
        return;
      }
      const infoKartu = buatInfoKartuModel(eksperimenDipilih, versiSekarang);
      const hasilLengkap = {
        ...eksperimenDipilih.hasil,
        konfigurasi:
          eksperimenDipilih.hasil.konfigurasi ?? eksperimenDipilih.konfigurasi,
      };
      const res = await pastikanKlien().ekspor({
        jenis: "kartu_model",
        hasil: hasilLengkap,
        info: infoKartu,
      });
      if (gen !== generasiRef.current || res.jenis !== "kartu_model") {
        return;
      }
      const slug = bersihkanNamaFileUnduh(eksperimenDipilih.nama, "model");
      unduhBlobAman(
        new Blob([res.html], { type: "text/html;charset=utf-8" }),
        `kartu-model-${slug}.html`,
      );
      setInfo("Kartu model HTML mulai diunduh.");
    } catch (err) {
      if (gen === generasiRef.current) {
        setGalat(
          err instanceof Error ? err.message : "Gagal membuat kartu model.",
        );
      }
    } finally {
      if (gen === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  };

  const handleUnduhPaketZip = async () => {
    if (
      !eksperimenDipilih ||
      !modelLokalDipilih ||
      modelLokalDipilih.eksperimenId !== eksperimenDipilih.id
    ) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;
    setSedangProses(true);
    setGalat("");
    setInfo("");

    try {
      const cek = await verifikasiSha256Model(modelLokalDipilih);
      if (gen !== generasiRef.current) {
        return;
      }
      if (!cek.sah) {
        setGalat(cek.pesan);
        return;
      }

      const versiSekarang = await pastikanMesinSiap(gen);
      if (gen !== generasiRef.current) {
        return;
      }

      const desimal = ambilDesimalEksperimen(
        eksperimenDipilih,
        daftarVersiData,
      );
      const namaData = namaFileDataUntukPaket(
        versiDataCocok?.namaFile ?? eksperimenDipilih.datasetNama,
      );
      const infoKartu = buatInfoKartuModel(eksperimenDipilih, versiSekarang);
      const hasilLengkap = {
        ...eksperimenDipilih.hasil,
        konfigurasi:
          eksperimenDipilih.hasil.konfigurasi ?? eksperimenDipilih.konfigurasi,
      };
      const daftarAlgoritma =
        eksperimenDipilih.algoritma.length > 0
          ? eksperimenDipilih.algoritma
          : eksperimenDipilih.hasil.papan
              .map((p) => p.algoritma)
              .filter((a) => a !== "dasar");

      const res = await pastikanKlien().ekspor(
        {
          jenis: "paket",
          hasil: hasilLengkap,
          info: infoKartu,
          model_bytes: modelLokalDipilih.bytes,
          notebook_opsi: {
            nama_file: namaData,
            target: eksperimenDipilih.target,
            tugas: eksperimenDipilih.tugas,
            algoritma: daftarAlgoritma,
            cfg: eksperimenDipilih.konfigurasi,
            desimal,
          },
          desimal,
          ...(sertakanDataLatih && versiDataCocok
            ? {
                data: {
                  nama: namaData,
                  bytes: versiDataCocok.bytes,
                },
              }
            : {}),
        },
        (p) => {
          if (gen === generasiRef.current) {
            setProgres(p);
          }
        },
      );
      if (gen !== generasiRef.current || res.jenis !== "paket") {
        return;
      }

      const slug = bersihkanNamaFileUnduh(eksperimenDipilih.nama, "eksperimen");
      unduhBlobAman(
        new Blob([res.buffer], { type: "application/zip" }),
        `paket-${slug}.zip`,
      );
      setInfo("Paket ZIP eksperimen mulai diunduh.");
    } catch (err) {
      if (gen === generasiRef.current) {
        if (err instanceof GalatMesin && err.kode === "dibatalkan") {
          setInfo("Pembuatan paket dibatalkan.");
        } else {
          setGalat(
            err instanceof Error ? err.message : "Gagal membuat paket ZIP.",
          );
        }
      }
    } finally {
      if (gen === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  };

  if (proyekTidakDitemukan) {
    return (
      <div className="mx-auto max-w-[920px] p-6">
        <div className="rounded-panel border border-garis bg-panel p-6">
          <h1 className="m-0 text-[20px] font-semibold text-teks">
            Proyek tidak ditemukan
          </h1>
          <p className="mt-2 mb-4 text-[14px] text-redup">
            Proyek yang kamu buka tidak ada atau tidak bisa diakses oleh akun
            ini.
          </p>
          <Link
            href="/proyek"
            className="inline-block rounded-tombol bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar no-underline"
          >
            Kembali ke Daftar proyek
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1040px] min-w-0 px-4 py-6 sm:px-6">
      <header className="mb-5">
        <div className="text-[12px] text-redup">
          {proyekCloud ? proyekCloud.nama : "Mode coba di browser ini"}
        </div>
        <h1 className="mt-1 mb-1 text-[22px] font-semibold text-teks">Unduh</h1>
        <p className="m-0 text-[13px] text-redup">
          Bawa keluar hasil prediksi, data CSV aman, model joblib, notebook,
          kartu model HTML, atau paket ZIP lengkap untuk dijalankan di Python
          desktop.
        </p>
      </header>

      {memuatAwal ? (
        <div className="rounded-panel border border-garis bg-panel p-6 text-[13px] text-redup">
          Memuat daftar eksperimen dan berkas unduhan...
        </div>
      ) : daftarEksperimen.length === 0 ? (
        <section className="rounded-panel border border-garis bg-panel p-6">
          <h2 className="m-0 text-[17px] font-semibold text-teks">
            Belum ada berkas eksperimen yang siap diunduh
          </h2>
          <p className="mt-2 mb-4 text-[13px] text-redup">
            Latih model terlebih dahulu untuk membuat kartu model, notebook,
            model joblib, dan paket ZIP. Untuk mengekspor kontrak ODCS, buka
            halaman Kontrak data.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/proyek/${proyekId}/model`}
              className="rounded-tombol bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar no-underline"
            >
              Ke Latih model
            </Link>
            <Link
              href={`/proyek/${proyekId}/kontrak`}
              className="rounded-tombol border border-garis bg-naik px-4 py-2 text-[13px] font-medium text-teks no-underline hover:bg-sorot"
            >
              Ke Kontrak data
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid min-w-0 gap-5">
          <section className="rounded-panel border border-garis bg-panel p-5">
            <label
              htmlFor="pilih-eksperimen-unduh"
              className="mb-1.5 block text-[12px] font-medium text-redup"
            >
              Pilih eksperimen untuk diunduh
            </label>
            <select
              id="pilih-eksperimen-unduh"
              data-testid="pilih-eksperimen-unduh"
              value={eksperimenDipilihId}
              disabled={sedangProses}
              onChange={(e) => {
                setEksperimenDipilihId(e.target.value);
                setSertakanDataLatih(false);
                setGalat("");
                setInfo("");
              }}
              className="w-full max-w-full rounded-tombol border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
            >
              {daftarEksperimen.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nama} ({labelAlgoritma(e.hasil.pemenang)}){" "}
                  {petaModelLokal.has(e.id) ? "[model siap]" : "[hanya metadata]"}
                </option>
              ))}
            </select>
          </section>

          {sedangProses && (
            <div
              role="status"
              className="rounded-panel border border-garis bg-panel px-4 py-3 text-[13px] text-teks"
            >
              {progres?.pesan ?? "Menyiapkan berkas unduhan..."}
            </div>
          )}

          {info && (
            <div
              data-testid="info-unduh"
              className="rounded-isi border border-garis bg-naik px-4 py-2.5 text-[13px] text-teks"
            >
              {info}
            </div>
          )}

          {galat && (
            <div
              data-testid="galat-unduh"
              role="alert"
              className="rounded-isi border border-buruk bg-naik px-4 py-3 text-[13px] text-buruk"
            >
              {galat}
            </div>
          )}

          {eksperimenDipilih && (
            <KartuUnduhanEksperimen
              proyekId={proyekId}
              eksperimen={eksperimenDipilih}
              modelLokal={modelLokalDipilih}
              versiDataCocok={versiDataCocok}
              hasilPrediksiMemori={hasilPrediksiMemori}
              versiMesinSekarang={versiMesinWorker}
              sertakanDataLatih={sertakanDataLatih}
              onToggleSertakanDataLatih={setSertakanDataLatih}
              sedangProses={sedangProses}
              onUnduhHasilPrediksi={handleUnduhHasilPrediksi}
              onUnduhDataCsv={handleUnduhDataCsv}
              onUnduhModelJoblib={handleUnduhModelJoblib}
              onUnduhNotebook={handleUnduhNotebook}
              onUnduhKartuModel={handleUnduhKartuModel}
              onUnduhPaketZip={handleUnduhPaketZip}
            />
          )}
        </div>
      )}
    </div>
  );
}
