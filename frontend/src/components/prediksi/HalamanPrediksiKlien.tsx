"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { FormPrediksiSatuBaris } from "@/components/prediksi/FormPrediksiSatuBaris";
import { PilihEksperimenModel } from "@/components/prediksi/PilihEksperimenModel";
import { PrediksiCsvPanel } from "@/components/prediksi/PrediksiCsvPanel";
import { adalahUuid } from "@/lib/auth/tujuan";
import { ambilKolomDataPribadi } from "@/lib/kontrak/validasi";
import { KlienMesin } from "@/lib/mesin/klien";
import {
  GalatMesin,
  type BidangFormPrediksi,
  type HasilPrediksi,
  type ProgresWorker,
} from "@/lib/mesin/tipe";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import {
  daftarEksperimenLokal,
  daftarKontrakLokal,
  daftarModelLokal,
  daftarVersi,
  type EksperimenRekaman,
  type KontrakRekaman,
  type ModelLokalRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import {
  ambilDesimalEksperimen,
  buatKontrakSatuBaris,
  cariKontrakEksperimen,
  verifikasiSha256Model,
} from "@/lib/prediksi/bantu";
import {
  hapusHasilPrediksiMemori,
  simpanHasilPrediksiMemori,
} from "@/lib/prediksi/memori";
import {
  ambilDaftarEksperimenCloud,
  cloudKeEksperimenRekaman,
} from "@/lib/supabase/eksperimen";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  ambilDaftarKontrakCloud,
  cloudKeKontrakRekaman,
} from "@/lib/supabase/kontrak";
import {
  ambilDatasetProyekCloud,
  ambilProyekById,
  type ProyekCloud,
} from "@/lib/supabase/proyek";

interface PropsHalamanPrediksiKlien {
  proyekId: string;
}

export function HalamanPrediksiKlien({ proyekId }: PropsHalamanPrediksiKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const generasiRef = useRef<number>(0);
  const modelEksperimenDiWorkerRef = useRef<string | null>(null);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] = useState(false);

  const [daftarVersiData, setDaftarVersiData] = useState<VersiDataset[]>([]);
  const [kontrakProyek, setKontrakProyek] = useState<KontrakRekaman[]>([]);
  const [daftarEksperimen, setDaftarEksperimen] = useState<
    EksperimenRekaman[]
  >([]);
  const [daftarModel, setDaftarModel] = useState<ModelLokalRekaman[]>([]);

  const [eksperimenDipilihId, setEksperimenDipilihId] = useState<string>("");
  const [formPrediksi, setFormPrediksi] = useState<BidangFormPrediksi[]>([]);
  const [fiturModel, setFiturModel] = useState<string[]>([]);
  const [versiMesinWorker, setVersiMesinWorker] =
    useState<string>(VERSI_MESIN_AWAL);

  const [hasilSatuBaris, setHasilSatuBaris] = useState<HasilPrediksi | null>(
    null,
  );
  const [hasilCsv, setHasilCsv] = useState<HasilPrediksi | null>(null);

  const [memuatAwal, setMemuatAwal] = useState<boolean>(true);
  const [sedangProses, setSedangProses] = useState<boolean>(false);
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [galatVerifikasiModel, setGalatVerifikasiModel] = useState<string>("");
  const [galatUmum, setGalatUmum] = useState<string>("");
  const [infoPesan, setInfoPesan] = useState<string>("");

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

  const kontrakAktif = useMemo(
    () => kontrakProyek.find((k) => k.status === "aktif") ?? null,
    [kontrakProyek],
  );

  const { kontrak: kontrakEksperimen, tercatatTapiHilang } = useMemo(() => {
    if (!eksperimenDipilih) {
      return { kontrak: null, tercatatTapiHilang: false };
    }
    return cariKontrakEksperimen(eksperimenDipilih, kontrakProyek);
  }, [eksperimenDipilih, kontrakProyek]);

  const kolomPribadiKontrak = useMemo(() => {
    const set = new Set<string>();
    const acuan = kontrakEksperimen ?? kontrakAktif;
    if (acuan) {
      for (const c of ambilKolomDataPribadi(acuan.isi)) {
        set.add(c);
      }
    }
    return set;
  }, [kontrakEksperimen, kontrakAktif]);

  const desimalBawaan = useMemo(() => {
    if (!eksperimenDipilih) {
      return ".";
    }
    return ambilDesimalEksperimen(eksperimenDipilih, daftarVersiData);
  }, [eksperimenDipilih, daftarVersiData]);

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
      modelEksperimenDiWorkerRef.current = null;
    };
  }, []);

  // Bersihkan worker dan memori saat ganti akun / pemilik.
  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      generasiRef.current += 1;
      klienRef.current?.tutup();
      klienRef.current = null;
      modelEksperimenDiWorkerRef.current = null;
      hapusHasilPrediksiMemori();
      Promise.resolve().then(() => {
        setFormPrediksi([]);
        setFiturModel([]);
        setHasilSatuBaris(null);
        setHasilCsv(null);
        setGalatVerifikasiModel("");
        setGalatUmum("");
        setInfoPesan("");
      });
    }
  }, [pemilikId]);

  // Muat daftar eksperimen, model lokal, kontrak, dan versi data.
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
      setGalatUmum("");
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

          const [versiLokal, dsCloud, kontrakCloud, eksCloud, eksLokal, modelLokal] =
            await Promise.all([
              daftarVersi(pemilikId, proyekId),
              ambilDatasetProyekCloud(klienSb, proyekId),
              ambilDaftarKontrakCloud(klienSb, proyekId),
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
            setKontrakProyek(
              kontrakCloud.map((r) => cloudKeKontrakRekaman(pemilikId, r)),
            );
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
          const [versiLokal, kontrakLokal, eksLokal, modelLokal] =
            await Promise.all([
              daftarVersi(pemilikId, proyekId),
              daftarKontrakLokal(pemilikId, proyekId),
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
            setKontrakProyek(kontrakLokal);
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
          setGalatUmum(
            err instanceof Error
              ? err.message
              : "Gagal memuat daftar eksperimen dan model.",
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

  const pastikanModelDimuatDiWorker = useCallback(
    async (
      eksperimen: EksperimenRekaman,
      modelLokal: ModelLokalRekaman,
      gen: number,
    ): Promise<boolean> => {
      const cek = await verifikasiSha256Model(modelLokal);
      if (gen !== generasiRef.current) {
        return false;
      }
      if (!cek.sah) {
        modelEksperimenDiWorkerRef.current = null;
        setFormPrediksi([]);
        setFiturModel([]);
        setGalatVerifikasiModel(cek.pesan);
        return false;
      }

      const klien = pastikanKlien();
      if (!klien.siap) {
        const resMuat = await klien.muat((p) => {
          if (gen === generasiRef.current) {
            setProgres(p);
          }
        });
        if (gen !== generasiRef.current) {
          return false;
        }
        setVersiMesinWorker(resMuat.versi.racik_mesin);
        modelEksperimenDiWorkerRef.current = null;
      }

      if (modelEksperimenDiWorkerRef.current !== eksperimen.id) {
        const resModel = await klien.muatModel(
          modelLokal.bytes,
          eksperimen.id,
          (p) => {
            if (gen === generasiRef.current) {
              setProgres(p);
            }
          },
        );
        if (gen !== generasiRef.current) {
          return false;
        }
        modelEksperimenDiWorkerRef.current = resModel.eksperimen_id;
        setFormPrediksi(resModel.form);
        setFiturModel(resModel.fitur);
      }

      return true;
    },
    [pastikanKlien],
  );

  // Setiap kali eksperimen yang dipilih berubah, verifikasi SHA-256 dan muat model ke worker.
  useEffect(() => {
    generasiRef.current += 1;
    const gen = generasiRef.current;

    void (async () => {
      await Promise.resolve();
      if (gen !== generasiRef.current) {
        return;
      }
      setHasilSatuBaris(null);
      setHasilCsv(null);
      setGalatVerifikasiModel("");
      setGalatUmum("");
      setInfoPesan("");
      setFormPrediksi([]);
      setFiturModel([]);

      if (!eksperimenDipilih || !modelLokalDipilih) {
        modelEksperimenDiWorkerRef.current = null;
        return;
      }

      setSedangProses(true);
      try {
        await pastikanModelDimuatDiWorker(
          eksperimenDipilih,
          modelLokalDipilih,
          gen,
        );
      } catch (err) {
        if (gen !== generasiRef.current) {
          return;
        }
        modelEksperimenDiWorkerRef.current = null;
        if (err instanceof GalatMesin && err.kode === "dibatalkan") {
          setInfoPesan("Pemuatan model dibatalkan.");
        } else {
          setGalatUmum(
            err instanceof Error
              ? err.message
              : "Gagal memuat model ke mesin browser.",
          );
        }
      } finally {
        if (gen === generasiRef.current) {
          setSedangProses(false);
          setProgres(null);
        }
      }
    })();
  }, [eksperimenDipilih, modelLokalDipilih, pastikanModelDimuatDiWorker]);

  const handlePilihEksperimen = (idBaru: string) => {
    if (idBaru === eksperimenDipilihId) {
      return;
    }
    hapusHasilPrediksiMemori();
    modelEksperimenDiWorkerRef.current = null;
    setEksperimenDipilihId(idBaru);
  };

  const handleBatalProses = () => {
    generasiRef.current += 1;
    klienRef.current?.batal();
    modelEksperimenDiWorkerRef.current = null;
    setSedangProses(false);
    setProgres(null);
    setGalatUmum("");
    setInfoPesan(
      "Prediksi dibatalkan. Kamu bisa langsung menjalankan prediksi berikutnya.",
    );
  };

  const handlePrediksiSatuBaris = async (baris: Record<string, unknown>) => {
    if (!eksperimenDipilih || !modelLokalDipilih) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;

    setSedangProses(true);
    setGalatUmum("");
    setGalatVerifikasiModel("");
    setInfoPesan("");
    setHasilSatuBaris(null);

    try {
      const siap = await pastikanModelDimuatDiWorker(
        eksperimenDipilih,
        modelLokalDipilih,
        gen,
      );
      if (!siap || gen !== generasiRef.current) {
        return;
      }

      const fiturAktif =
        fiturModel.length > 0 ? fiturModel : eksperimenDipilih.hasil.fitur;
      const kontrakSatuBaris = kontrakEksperimen
        ? buatKontrakSatuBaris(kontrakEksperimen.isi, fiturAktif)
        : undefined;

      const res = await pastikanKlien().prediksi(
        {
          eksperimen_id: eksperimenDipilih.id,
          tugas: eksperimenDipilih.tugas,
          baris: [baris],
          kontrak: kontrakSatuBaris,
        },
        (p) => {
          if (gen === generasiRef.current) {
            setProgres(p);
          }
        },
      );
      if (gen !== generasiRef.current) {
        return;
      }
      setHasilSatuBaris(res);
    } catch (err) {
      if (gen !== generasiRef.current) {
        return;
      }
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Prediksi dibatalkan.");
      } else {
        setGalatUmum(
          err instanceof Error
            ? err.message
            : "Prediksi satu baris gagal dijalankan.",
        );
      }
    } finally {
      if (gen === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  };

  const handlePrediksiCsv = async (opsi: {
    file: File;
    desimal: "." | ",";
    abaikanKolom: string[];
  }) => {
    if (!eksperimenDipilih || !modelLokalDipilih) {
      return;
    }
    generasiRef.current += 1;
    const gen = generasiRef.current;

    setSedangProses(true);
    setGalatUmum("");
    setGalatVerifikasiModel("");
    setInfoPesan("");
    setHasilCsv(null);

    try {
      const siap = await pastikanModelDimuatDiWorker(
        eksperimenDipilih,
        modelLokalDipilih,
        gen,
      );
      if (!siap || gen !== generasiRef.current) {
        return;
      }

      const buffer = await opsi.file.arrayBuffer();
      if (gen !== generasiRef.current) {
        return;
      }

      const res = await pastikanKlien().prediksi(
        {
          eksperimen_id: eksperimenDipilih.id,
          tugas: eksperimenDipilih.tugas,
          buffer,
          desimal: opsi.desimal,
          kontrak: kontrakEksperimen?.isi,
          abaikan_kolom: opsi.abaikanKolom,
        },
        (p) => {
          if (gen === generasiRef.current) {
            setProgres(p);
          }
        },
      );
      if (gen !== generasiRef.current) {
        return;
      }

      setHasilCsv(res);
      if (!res.ditolak) {
        simpanHasilPrediksiMemori({
          pemilikId,
          proyekId,
          eksperimenId: eksperimenDipilih.id,
          eksperimenNama: eksperimenDipilih.nama,
          jumlahBaris: res.jumlah_baris,
          pratinjau: res.pratinjau,
          ringkasan: res.ringkasan,
          csvAman: res.csv_aman,
          dibuatPada: new Date().toISOString(),
        });
      }
    } catch (err) {
      if (gen !== generasiRef.current) {
        return;
      }
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Prediksi CSV dibatalkan.");
      } else {
        setGalatUmum(
          err instanceof Error
            ? err.message
            : "Prediksi berkas CSV gagal dijalankan.",
        );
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
        <h1 className="mt-1 mb-1 text-[22px] font-semibold text-teks">
          Prediksi
        </h1>
        <p className="m-0 text-[13px] text-redup">
          Periksa data baru dengan kontrak eksperimen sebelum membuat prediksi
          satu baris atau berkas CSV. Semua perhitungan berjalan di browser.
        </p>
      </header>

      {memuatAwal ? (
        <div className="rounded-panel border border-garis bg-panel p-6 text-[13px] text-redup">
          Memuat daftar eksperimen dan model...
        </div>
      ) : daftarEksperimen.length === 0 ? (
        <section className="rounded-panel border border-garis bg-panel p-6">
          <h2 className="m-0 text-[17px] font-semibold text-teks">
            Belum ada model siap pakai
          </h2>
          <p className="mt-2 mb-4 text-[13px] text-redup">
            Latih model terlebih dahulu di halaman Latih model agar kamu bisa
            mencoba prediksi satu baris atau mengunggah berkas CSV baru.
          </p>
          <Link
            href={`/proyek/${proyekId}/model`}
            className="inline-block rounded-tombol bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar no-underline"
          >
            Ke halaman Latih model
          </Link>
        </section>
      ) : (
        <div className="grid min-w-0 gap-5">
          <PilihEksperimenModel
            proyekId={proyekId}
            daftarEksperimen={daftarEksperimen}
            petaModelLokal={petaModelLokal}
            eksperimenDipilihId={eksperimenDipilihId}
            onPilihEksperimen={handlePilihEksperimen}
            eksperimenDipilih={eksperimenDipilih}
            modelLokalDipilih={modelLokalDipilih}
            kontrakEksperimen={kontrakEksperimen}
            kontrakTercatatTapiHilang={tercatatTapiHilang}
            kontrakAktif={kontrakAktif}
            galatVerifikasiModel={galatVerifikasiModel}
            versiMesinSekarang={versiMesinWorker}
            sedangProses={sedangProses}
          />

          {sedangProses && (
            <div
              data-testid="status-proses-prediksi"
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-garis bg-panel px-4 py-3 text-[13px]"
            >
              <span className="text-teks">
                {progres?.pesan ?? "Menjalankan mesin Python di browser..."}
              </span>
              <button
                type="button"
                data-testid="tombol-batal-prediksi"
                onClick={handleBatalProses}
                className="rounded-tombol border border-buruk bg-naik px-3 py-1.5 text-[12px] font-medium text-buruk hover:bg-sorot"
              >
                Batalkan
              </button>
            </div>
          )}

          {infoPesan && (
            <div
              data-testid="info-prediksi"
              className="rounded-isi border border-garis bg-naik px-4 py-2.5 text-[13px] text-teks"
            >
              {infoPesan}
            </div>
          )}

          {galatUmum && (
            <div
              data-testid="galat-prediksi"
              role="alert"
              className="rounded-isi border border-buruk bg-naik px-4 py-3 text-[13px] text-buruk"
            >
              {galatUmum}
            </div>
          )}

          {eksperimenDipilih &&
            modelLokalDipilih &&
            !galatVerifikasiModel &&
            !sedangProses &&
            formPrediksi.length === 0 && (
              <div className="rounded-panel border border-garis bg-panel p-4">
                <p className="mt-0 mb-3 text-[13px] text-redup">
                  Model belum termuat di mesin browser. Muat ulang model untuk
                  menampilkan formulir dan prediksi CSV.
                </p>
                <button
                  type="button"
                  data-testid="tombol-muat-ulang-model"
                  onClick={() => {
                    generasiRef.current += 1;
                    const gen = generasiRef.current;
                    setSedangProses(true);
                    setGalatUmum("");
                    setGalatVerifikasiModel("");
                    setInfoPesan("");
                    void (async () => {
                      try {
                        await pastikanModelDimuatDiWorker(
                          eksperimenDipilih,
                          modelLokalDipilih,
                          gen,
                        );
                      } catch (err) {
                        if (gen !== generasiRef.current) {
                          return;
                        }
                        if (
                          err instanceof GalatMesin &&
                          err.kode === "dibatalkan"
                        ) {
                          setInfoPesan("Pemuatan model dibatalkan.");
                        } else {
                          setGalatUmum(
                            err instanceof Error
                              ? err.message
                              : "Gagal memuat model ke mesin browser.",
                          );
                        }
                      } finally {
                        if (gen === generasiRef.current) {
                          setSedangProses(false);
                          setProgres(null);
                        }
                      }
                    })();
                  }}
                  className="rounded-tombol border-0 bg-aksen px-4 py-2 text-[13px] font-semibold text-dasar hover:opacity-95"
                >
                  Muat ulang model
                </button>
              </div>
            )}

          {eksperimenDipilih &&
            modelLokalDipilih &&
            !galatVerifikasiModel &&
            formPrediksi.length > 0 && (
              <>
                <FormPrediksiSatuBaris
                  key={`form-${eksperimenDipilih.id}-${kontrakEksperimen?.id ?? "tanpa"}`}
                  form={formPrediksi}
                  kontrak={kontrakEksperimen?.isi ?? null}
                  target={eksperimenDipilih.target}
                  tugas={eksperimenDipilih.tugas}
                  sedangProses={sedangProses}
                  onPrediksiSatuBaris={handlePrediksiSatuBaris}
                  hasil={hasilSatuBaris}
                />

                <PrediksiCsvPanel
                  key={`csv-${eksperimenDipilih.id}-${kontrakEksperimen?.id ?? "tanpa"}-${desimalBawaan}`}
                  eksperimenNama={eksperimenDipilih.nama}
                  target={eksperimenDipilih.target}
                  fitur={
                    fiturModel.length > 0
                      ? fiturModel
                      : eksperimenDipilih.hasil.fitur
                  }
                  kontrak={kontrakEksperimen?.isi ?? null}
                  kolomPribadiKontrak={kolomPribadiKontrak}
                  desimalBawaan={desimalBawaan}
                  sedangProses={sedangProses}
                  onJalankanPrediksiCsv={handlePrediksiCsv}
                  hasil={hasilCsv}
                />
              </>
            )}
        </div>
      )}
    </div>
  );
}
