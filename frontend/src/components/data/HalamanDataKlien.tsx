"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { EditorTabelManual } from "@/components/data/EditorTabelManual";
import { adalahUuid } from "@/lib/auth/tujuan";
import { ambilKolomDataPribadi } from "@/lib/kontrak/validasi";
import { KlienMesin } from "@/lib/mesin/klien";
import { BATAS_UKURAN_FILE_BYTE } from "@/lib/mesin/konstanta";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import {
  DAFTAR_TIPE_KOLOM,
  GalatMesin,
  type HasilProfil,
  type NilaiSel,
  type PratinjauTabel,
  type ProgresWorker,
  type TipeKolom,
} from "@/lib/mesin/tipe";
import {
  GalatPenyimpanan,
  daftarKontrakLokal,
  daftarPemeriksaanLokal,
  daftarVersi,
  hapusSemuaVersiProyek,
  hapusVersiTunggalLokal,
  hitungDampakHapusVersi,
  hitungSha256,
  hitungStatusKontrakVersi,
  perbaruiKoreksiTipe,
  simpanVersiBaru,
  tandaiDatasetCloudId,
  type AsalData,
  type KontrakRekaman,
  type PemeriksaanRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  ambilDaftarKontrakCloud,
  ambilRiwayatPemeriksaanCloud,
  cloudKeKontrakRekaman,
  cloudKePemeriksaanRekaman,
} from "@/lib/supabase/kontrak";
import {
  ambilDatasetProyekCloud,
  ambilProyekById,
  hapusDatasetCloudLaluLokal,
  perbaruiKoreksiTipeCloud,
  simpanMetadataDatasetCloud,
  type DatasetCloud,
  type ProyekCloud,
} from "@/lib/supabase/proyek";
import { buatPayloadDatasetMetadata } from "@/lib/supabase/sanitasi";

const URL_CONTOH_CSV =
  process.env.NEXT_PUBLIC_URL_CONTOH_CSV ?? "/contoh-pelanggan.csv";

const LABEL_TIPE: Record<TipeKolom, string> = {
  teks: "teks",
  bilangan_bulat: "bilangan bulat",
  desimal: "desimal",
  tanggal: "tanggal",
  boolean: "boolean",
  kategori: "kategori",
};

const LABEL_ASAL: Record<AsalData, string> = {
  contoh: "Data contoh",
  unggah: "Unggah CSV",
  manual: "Input manual",
  bersihkan: "Hasil bersihkan",
};

interface PratinjauTertunda {
  namaFile: string;
  desimal: "." | ",";
  asal: AsalData;
  sha256: string;
  versiMesin: string;
  hashMesin: string;
  bytes: ArrayBuffer;
  profil: HasilProfil;
  pratinjau: PratinjauTabel;
}

type TargetUlangi =
  | { jenis: "versi"; target: VersiDataset }
  | {
      jenis: "kandidat";
      opsi: {
        namaFile: string;
        bytes: ArrayBuffer;
        desimal: "." | ",";
        asal: AsalData;
        langsungSimpan: boolean;
        daftarSaatIni: VersiDataset[];
      };
    }
  | { jenis: "contoh" };

interface PropsHalamanDataKlien {
  proyekId: string;
  muatContohOtomatis?: boolean;
}

function formatAngka(nilai: number, digit = 1): string {
  return nilai.toLocaleString("id-ID", {
    maximumFractionDigits: digit,
  });
}

function formatSel(nilai: NilaiSel): string {
  if (nilai === null || nilai === undefined) {
    return "";
  }
  if (typeof nilai === "boolean") {
    return nilai ? "true" : "false";
  }
  return String(nilai);
}

function formatWaktu(iso: string): string {
  const tanggal = new Date(iso);
  if (Number.isNaN(tanggal.getTime())) {
    return iso;
  }
  return tanggal.toLocaleString("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function hitungTotalKosong(profil: HasilProfil): number {
  return profil.kolom.reduce((acc, k) => acc + k.kosong, 0);
}

export function HalamanDataKlien({
  proyekId,
  muatContohOtomatis = false,
}: PropsHalamanDataKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const versiMesinRef = useRef<string>(VERSI_MESIN_AWAL);
  const hashMesinRef = useRef<string>("");
  const generasiRef = useRef<number>(0);
  const inputFileRef = useRef<HTMLInputElement>(null);
  const ulangiTargetRef = useRef<TargetUlangi | null>(null);
  const sudahCobaAutoContohRef = useRef<boolean>(false);
  const pakaiDataContohRef = useRef<
    ((daftarAcuan?: VersiDataset[]) => Promise<void>) | null
  >(null);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] =
    useState<boolean>(false);
  const [datasetCloudTanpaLokal, setDatasetCloudTanpaLokal] = useState<
    DatasetCloud[]
  >([]);
  const [kontrakProyek, setKontrakProyek] = useState<KontrakRekaman[]>([]);
  const [riwayatPeriksa, setRiwayatPeriksa] = useState<PemeriksaanRekaman[]>(
    [],
  );

  const [daftar, setDaftar] = useState<VersiDataset[]>([]);
  const [versiAktifId, setVersiAktifId] = useState<string | null>(null);
  const [versiDiWorkerId, setVersiDiWorkerId] = useState<string | null>(null);
  const [pratinjauTertunda, setPratinjauTertunda] =
    useState<PratinjauTertunda | null>(null);
  const [modeManual, setModeManual] = useState<boolean>(false);
  const [desimal, setDesimal] = useState<"." | ",">(".");

  const [memuatAwal, setMemuatAwal] = useState<boolean>(true);
  const [sedangProses, setSedangProses] = useState<boolean>(false);
  const [progresMesin, setProgresMesin] = useState<ProgresWorker | null>(null);
  const [galatMuatMesin, setGalatMuatMesin] = useState<string>("");
  const [galatAksi, setGalatAksi] = useState<string>("");
  const [infoPesan, setInfoPesan] = useState<string>("");
  const [galatPenyimpanan, setGalatPenyimpanan] = useState<string>("");
  const [konfirmasiHapus, setKonfirmasiHapus] = useState<boolean>(false);
  const [konfirmasiHapusVersiId, setKonfirmasiHapusVersiId] = useState<
    string | null
  >(null);
  const [dampakHapusVersi, setDampakHapusVersi] = useState<{
    jumlahEksperimen: number;
    jumlahModel: number;
  }>({ jumlahEksperimen: 0, jumlahModel: 0 });

  const versiAktif = daftar.find((item) => item.id === versiAktifId) ?? null;
  const kontrakAktif =
    kontrakProyek.find((k) => k.status === "aktif") ?? null;
  const kontrakAcuanPribadi = kontrakAktif ?? kontrakProyek[0] ?? null;
  const kolomPribadi = ambilKolomDataPribadi(kontrakAcuanPribadi?.isi ?? null);
  const statusKontrakVersiAktif = hitungStatusKontrakVersi(
    versiAktif,
    kontrakAktif,
    riwayatPeriksa,
  );

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
    };
  }, []);

  // Saat sesi berganti, kosongkan data di worker dan layar agar tidak ada kebocoran antar akun.
  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      generasiRef.current += 1;
      klienRef.current?.batal();
      setDaftar([]);
      setVersiAktifId(null);
      setVersiDiWorkerId(null);
      setPratinjauTertunda(null);
      setDatasetCloudTanpaLokal([]);
      setProyekCloud(null);
      setProyekTidakDitemukan(false);
      setGalatAksi("");
      setInfoPesan("");
    }
  }, [pemilikId]);

  function ambilKlien(): KlienMesin {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }

  const pastikanMesinSiap = useCallback(
    async (generasi: number): Promise<KlienMesin | null> => {
      const klien = ambilKlien();
      if (klien.siap) {
        return klien;
      }

      setGalatMuatMesin("");
      setProgresMesin({
        tahap: "muat",
        pesan: "Menyiapkan mesin Python di browser...",
      });

      const hasilMuat = await klien.muat((p) => {
        if (generasi === generasiRef.current) {
          setProgresMesin(p);
        }
      });

      if (generasi !== generasiRef.current) {
        return null;
      }

      versiMesinRef.current = hasilMuat.versi.racik_mesin;
      hashMesinRef.current = hasilMuat.versi.hash_mesin;
      setProgresMesin(null);
      return klien;
    },
    [],
  );

  const sinkronkanMetadataBaru = useCallback(
    async (
      tersimpan: VersiDataset,
      daftarSebelumnya: VersiDataset[],
    ): Promise<VersiDataset> => {
      if (!proyekCloud || !pengguna) {
        return tersimpan;
      }
      const klienSupabase = ambilKlienSupabase();
      if (!klienSupabase) {
        return tersimpan;
      }

      // Unggahan biasa memakai induk_id = null; hanya hasil bersihkan yang memakai induk sebenarnya.
      const indukVersi = tersimpan.indukId
        ? daftarSebelumnya.find((v) => v.id === tersimpan.indukId)
        : null;
      const indukCloudId = indukVersi?.datasetCloudId ?? null;

      const payload = buatPayloadDatasetMetadata({
        id: tersimpan.calonCloudId,
        proyekId: proyekCloud.id,
        namaFile: tersimpan.namaFile,
        versi: tersimpan.nomor,
        indukId: indukCloudId,
        sha256: tersimpan.sha256,
        profil: tersimpan.profil,
        desimal: tersimpan.desimal,
        asal: tersimpan.asal,
        koreksiTipe: tersimpan.koreksiTipe,
        versiMesin: tersimpan.versiMesin,
        hashMesin: tersimpan.hashMesin ?? "",
        resep: [],
      });

      const cloud = await simpanMetadataDatasetCloud(klienSupabase, payload);
      const diperbarui = await tandaiDatasetCloudId(
        pemilikId,
        tersimpan.id,
        cloud.id,
      );
      setDatasetCloudTanpaLokal((prev) =>
        prev.filter((d) => d.sidik_sha256 !== tersimpan.sha256),
      );
      return diperbarui;
    },
    [pemilikId, pengguna, proyekCloud],
  );

  const muatVersiKeWorker = useCallback(
    async (target: VersiDataset): Promise<void> => {
      const generasi = ++generasiRef.current;
      setSedangProses(true);
      setGalatAksi("");
      setGalatMuatMesin("");

      try {
        const klien = await pastikanMesinSiap(generasi);
        if (!klien || generasi !== generasiRef.current) {
          return;
        }

        const hasilBaca = await klien.baca(target.bytes, target.desimal);
        if (generasi !== generasiRef.current) {
          return;
        }

        const hasilProfil = await klien.profil();
        if (generasi !== generasiRef.current) {
          return;
        }

        setDaftar((prev) =>
          prev.map((v) =>
            v.id === target.id
              ? { ...v, profil: hasilProfil, pratinjau: hasilBaca.pratinjau }
              : v,
          ),
        );
        setVersiAktifId(target.id);
        setVersiDiWorkerId(target.id);
      } catch (err) {
        if (generasi !== generasiRef.current) {
          return;
        }
        if (err instanceof GalatMesin && err.kode === "gagal_muat_pyodide") {
          setGalatMuatMesin(err.message);
          ulangiTargetRef.current = { jenis: "versi", target };
        } else if (err instanceof GalatMesin) {
          setGalatAksi(err.message);
        } else {
          setGalatAksi("Gagal memuat versi data ke mesin browser.");
        }
      } finally {
        if (generasi === generasiRef.current) {
          setSedangProses(false);
          setProgresMesin(null);
        }
      }
    },
    [pastikanMesinSiap],
  );

  const prosesKandidatCsv = useCallback(
    async (opsi: {
      namaFile: string;
      bytes: ArrayBuffer;
      desimal: "." | ",";
      asal: AsalData;
      langsungSimpan: boolean;
      daftarSaatIni: VersiDataset[];
    }): Promise<void> => {
      const generasi = ++generasiRef.current;
      setSedangProses(true);
      setGalatAksi("");
      setInfoPesan("");
      setGalatMuatMesin("");

      try {
        const sha256 = await hitungSha256(opsi.bytes);
        if (generasi !== generasiRef.current) {
          return;
        }

        const duplikat = opsi.daftarSaatIni.find(
          (v) => v.sha256 === sha256 && v.desimal === opsi.desimal,
        );
        if (duplikat) {
          setInfoPesan(
            `Berkas dan pilihan desimal ini sama dengan Versi ${duplikat.nomor} (${duplikat.namaFile}). Tidak membuat versi kembar.`,
          );
          setPratinjauTertunda(null);
          setModeManual(false);
          setSedangProses(false);
          if (duplikat.id !== versiAktifId || versiDiWorkerId !== duplikat.id) {
            await muatVersiKeWorker(duplikat);
          }
          return;
        }

        const klien = await pastikanMesinSiap(generasi);
        if (!klien || generasi !== generasiRef.current) {
          return;
        }

        const hasilBaca = await klien.baca(opsi.bytes, opsi.desimal);
        if (generasi !== generasiRef.current) {
          return;
        }

        const hasilProfil = await klien.profil();
        if (generasi !== generasiRef.current) {
          return;
        }

        const kandidat: PratinjauTertunda = {
          namaFile: opsi.namaFile,
          desimal: opsi.desimal,
          asal: opsi.asal,
          sha256,
          versiMesin: versiMesinRef.current,
          hashMesin: hashMesinRef.current,
          bytes: opsi.bytes.slice(0),
          profil: hasilProfil,
          pratinjau: hasilBaca.pratinjau,
        };

        if (opsi.langsungSimpan) {
          try {
            let tersimpan = await simpanVersiBaru({
              pemilikId,
              proyekId,
              namaFile: kandidat.namaFile,
              desimal: kandidat.desimal,
              asal: kandidat.asal,
              waktuDibuat: new Date().toISOString(),
              sha256: kandidat.sha256,
              versiMesin: kandidat.versiMesin,
              hashMesin: kandidat.hashMesin,
              bytes: kandidat.bytes,
              profil: kandidat.profil,
              pratinjau: kandidat.pratinjau,
              koreksiTipe: {},
            });

            if (generasi !== generasiRef.current) {
              return;
            }

            let catatanCloud = "";
            try {
              tersimpan = await sinkronkanMetadataBaru(
                tersimpan,
                opsi.daftarSaatIni,
              );
            } catch {
              catatanCloud =
                " Metadata server gagal disinkronkan, tetapi data tetap tersimpan di browser ini.";
            }

            setGalatPenyimpanan("");
            setDaftar((prev) => [...prev, tersimpan]);
            setVersiAktifId(tersimpan.id);
            setVersiDiWorkerId(tersimpan.id);
            setPratinjauTertunda(null);
            setModeManual(false);
            setInfoPesan(
              `Data contoh dimuat dan disimpan sebagai Versi ${tersimpan.nomor}.${catatanCloud}`,
            );
          } catch (errIdb) {
            if (generasi !== generasiRef.current) {
              return;
            }
            const pesanIdb =
              errIdb instanceof GalatPenyimpanan
                ? errIdb.message
                : "Gagal menyimpan data ke browser.";
            setGalatPenyimpanan(pesanIdb);
            setPratinjauTertunda(kandidat);
          }
        } else {
          setPratinjauTertunda(kandidat);
          setModeManual(false);
        }
      } catch (err) {
        if (generasi !== generasiRef.current) {
          return;
        }
        if (err instanceof GalatMesin && err.kode === "gagal_muat_pyodide") {
          setGalatMuatMesin(err.message);
          ulangiTargetRef.current = { jenis: "kandidat", opsi };
        } else if (err instanceof GalatMesin) {
          setGalatAksi(err.message);
        } else {
          setGalatAksi("Gagal membaca berkas CSV. Coba periksa isi berkasnya.");
        }
      } finally {
        if (generasi === generasiRef.current) {
          setSedangProses(false);
          setProgresMesin(null);
        }
      }
    },
    [
      muatVersiKeWorker,
      pastikanMesinSiap,
      pemilikId,
      proyekId,
      sinkronkanMetadataBaru,
      versiAktifId,
      versiDiWorkerId,
    ],
  );

  const pakaiDataContoh = useCallback(
    async (daftarAcuan?: VersiDataset[]): Promise<void> => {
      setGalatAksi("");
      setInfoPesan("");
      setGalatMuatMesin("");
      setSedangProses(true);

      const jalankan = async () => {
        const respon = await fetch(URL_CONTOH_CSV);
        if (!respon.ok) {
          setGalatAksi("Gagal mengambil data contoh pelanggan.csv.");
          setSedangProses(false);
          return;
        }
        const buffer = await respon.arrayBuffer();
        await prosesKandidatCsv({
          namaFile: "pelanggan.csv",
          bytes: buffer,
          desimal: ".",
          asal: "contoh",
          langsungSimpan: true,
          daftarSaatIni: daftarAcuan ?? daftar,
        });
      };

      ulangiTargetRef.current = { jenis: "contoh" };
      try {
        await jalankan();
      } catch {
        setGalatAksi(
          "Gagal mengambil data contoh. Periksa koneksi lalu coba lagi.",
        );
        setSedangProses(false);
      }
    },
    [daftar, prosesKandidatCsv],
  );

  useEffect(() => {
    pakaiDataContohRef.current = pakaiDataContoh;
  }, [pakaiDataContoh]);

  useEffect(() => {
    if (memuatAuth) {
      return;
    }

    let aktif = true;

    async function bacaLokalDanCloud(): Promise<void> {
      setMemuatAwal(true);
      setProyekTidakDitemukan(false);
      setProyekCloud(null);
      setDatasetCloudTanpaLokal([]);

      let daftarCloud: DatasetCloud[] = [];

      if (adalahUuid(proyekId)) {
        const klienSupabase = ambilKlienSupabase();
        if (!pengguna || !klienSupabase) {
          if (aktif) {
            setProyekTidakDitemukan(true);
            setMemuatAwal(false);
          }
          return;
        }

        try {
          const p = await ambilProyekById(klienSupabase, proyekId);
          if (!aktif) {
            return;
          }
          if (!p) {
            setProyekTidakDitemukan(true);
            setMemuatAwal(false);
            return;
          }
          setProyekCloud(p);
          daftarCloud = await ambilDatasetProyekCloud(klienSupabase, p.id);
        } catch {
          if (aktif) {
            setProyekTidakDitemukan(true);
            setMemuatAwal(false);
          }
          return;
        }
      }

      try {
        const semua = await daftarVersi(pemilikId, proyekId);
        if (!aktif) {
          return;
        }
        setGalatPenyimpanan("");
        setDaftar(semua);

        // Muat kontrak dan riwayat untuk penyamaran kolom data pribadi & status kontrak versi aktif.
        try {
          if (adalahUuid(proyekId) && pengguna) {
            const klienSupabase = ambilKlienSupabase();
            if (klienSupabase) {
              const [kc, pc] = await Promise.all([
                ambilDaftarKontrakCloud(klienSupabase, proyekId),
                ambilRiwayatPemeriksaanCloud(klienSupabase, proyekId),
              ]);
              if (aktif) {
                const kList = kc.map((r) =>
                  cloudKeKontrakRekaman(pemilikId, r),
                );
                const petaK = new Map(kList.map((k) => [k.id, k]));
                const petaDs = new Map(
                  daftarCloud.map((d) => [
                    d.id,
                    { nama: d.nama, sha256: d.sidik_sha256, baris: d.baris },
                  ]),
                );
                setKontrakProyek(kList);
                setRiwayatPeriksa(
                  pc.map((r) =>
                    cloudKePemeriksaanRekaman(pemilikId, r, petaK, petaDs),
                  ),
                );
              }
            }
          } else {
            const [kl, pl] = await Promise.all([
              daftarKontrakLokal(pemilikId, proyekId),
              daftarPemeriksaanLokal(pemilikId, proyekId),
            ]);
            if (aktif) {
              setKontrakProyek(kl);
              setRiwayatPeriksa(pl);
            }
          }
        } catch {
          // Tidak memblokir tampilan data jika pembacaan kontrak gagal.
        }

        if (daftarCloud.length > 0) {
          const sidikLokal = new Set(semua.map((v) => v.sha256));
          setDatasetCloudTanpaLokal(
            daftarCloud.filter((d) => !sidikLokal.has(d.sidik_sha256)),
          );
        }

        if (semua.length > 0) {
          const terbaru = semua[semua.length - 1];
          setVersiAktifId(terbaru.id);
          void muatVersiKeWorker(terbaru);
        } else if (muatContohOtomatis && !sudahCobaAutoContohRef.current) {
          sudahCobaAutoContohRef.current = true;
          void pakaiDataContohRef.current?.([]);
        }
      } catch (err) {
        if (!aktif) {
          return;
        }
        const pesan =
          err instanceof GalatPenyimpanan
            ? err.message
            : "Gagal membaca penyimpanan lokal browser.";
        setGalatPenyimpanan(pesan);
      } finally {
        if (aktif) {
          setMemuatAwal(false);
        }
      }
    }

    void bacaLokalDanCloud();
    return () => {
      aktif = false;
    };
  }, [
    memuatAuth,
    muatContohOtomatis,
    muatVersiKeWorker,
    pemilikId,
    pengguna,
    proyekId,
  ]);

  async function tanganiPilihFile(file: File | null): Promise<void> {
    if (!file) {
      return;
    }

    setGalatAksi("");
    setInfoPesan("");

    // Tolak file di atas 10 MB langsung dari File.size sebelum membaca isinya.
    if (file.size > BATAS_UKURAN_FILE_BYTE) {
      setGalatAksi(
        "Ukuran berkas melebihi batas 10 MB. Pilih berkas CSV yang lebih kecil.",
      );
      if (inputFileRef.current) {
        inputFileRef.current.value = "";
      }
      return;
    }

    const bytes = await file.arrayBuffer();
    if (inputFileRef.current) {
      inputFileRef.current.value = "";
    }

    const desimalDipilih = desimal;
    const opsiKandidat = {
      namaFile: file.name,
      bytes,
      desimal: desimalDipilih,
      asal: "unggah" as const,
      langsungSimpan: false,
      daftarSaatIni: daftar,
    };
    ulangiTargetRef.current = { jenis: "kandidat", opsi: opsiKandidat };

    await prosesKandidatCsv(opsiKandidat);
  }

  async function tanganiPratinjauManual(
    namaFile: string,
    csvTeks: string,
  ): Promise<void> {
    const encoded = new TextEncoder().encode(csvTeks);
    const bytes = encoded.buffer.slice(
      encoded.byteOffset,
      encoded.byteOffset + encoded.byteLength,
    );

    const opsiKandidat = {
      namaFile,
      bytes,
      desimal: "." as const,
      asal: "manual" as const,
      langsungSimpan: false,
      daftarSaatIni: daftar,
    };
    ulangiTargetRef.current = { jenis: "kandidat", opsi: opsiKandidat };

    await prosesKandidatCsv(opsiKandidat);
  }

  async function simpanPratinjau(): Promise<void> {
    if (!pratinjauTertunda) {
      return;
    }
    setGalatAksi("");
    setInfoPesan("");
    setSedangProses(true);

    try {
      const duplikat = daftar.find(
        (v) =>
          v.sha256 === pratinjauTertunda.sha256 &&
          v.desimal === pratinjauTertunda.desimal,
      );
      if (duplikat) {
        setInfoPesan(
          `Berkas dan pilihan desimal ini sama dengan Versi ${duplikat.nomor}. Tidak membuat versi kembar.`,
        );
        setPratinjauTertunda(null);
        setSedangProses(false);
        await muatVersiKeWorker(duplikat);
        return;
      }

      let tersimpan = await simpanVersiBaru({
        pemilikId,
        proyekId,
        namaFile: pratinjauTertunda.namaFile,
        desimal: pratinjauTertunda.desimal,
        asal: pratinjauTertunda.asal,
        waktuDibuat: new Date().toISOString(),
        sha256: pratinjauTertunda.sha256,
        versiMesin: pratinjauTertunda.versiMesin,
        hashMesin: pratinjauTertunda.hashMesin,
        bytes: pratinjauTertunda.bytes,
        profil: pratinjauTertunda.profil,
        pratinjau: pratinjauTertunda.pratinjau,
        koreksiTipe: {},
      });

      let catatanCloud = "";
      try {
        tersimpan = await sinkronkanMetadataBaru(tersimpan, daftar);
      } catch {
        catatanCloud =
          " Metadata server gagal disinkronkan, tetapi data tetap tersimpan di browser ini.";
      }

      setGalatPenyimpanan("");
      setDaftar((prev) => [...prev, tersimpan]);
      setVersiAktifId(tersimpan.id);
      setVersiDiWorkerId(tersimpan.id);
      setPratinjauTertunda(null);
      setInfoPesan(
        `Versi ${tersimpan.nomor} (${tersimpan.namaFile}) berhasil disimpan di browser ini.${catatanCloud}`,
      );
    } catch (err) {
      const pesan =
        err instanceof GalatPenyimpanan
          ? err.message
          : "Gagal menyimpan versi baru ke browser.";
      setGalatPenyimpanan(pesan);
    } finally {
      setSedangProses(false);
    }
  }

  async function batalPratinjau(): Promise<void> {
    setPratinjauTertunda(null);
    setGalatAksi("");
    setInfoPesan("Pratinjau dibatalkan. Kembali ke versi sebelumnya.");
    if (versiAktif) {
      await muatVersiKeWorker(versiAktif);
    }
  }

  async function ubahKoreksiTipe(
    namaKolom: string,
    tipeBaru: TipeKolom,
  ): Promise<void> {
    if (!versiAktif) {
      return;
    }

    const tebakanMesin = versiAktif.profil.kolom.find(
      (k) => k.nama === namaKolom,
    )?.tipe;

    const koreksiBaru: Partial<Record<string, TipeKolom>> = {
      ...versiAktif.koreksiTipe,
    };
    if (tipeBaru === tebakanMesin) {
      delete koreksiBaru[namaKolom];
    } else {
      koreksiBaru[namaKolom] = tipeBaru;
    }

    try {
      const diperbarui = await perbaruiKoreksiTipe(
        pemilikId,
        versiAktif.id,
        koreksiBaru,
      );
      setGalatPenyimpanan("");
      setDaftar((prev) =>
        prev.map((item) => (item.id === diperbarui.id ? diperbarui : item)),
      );

      if (proyekCloud && diperbarui.datasetCloudId) {
        const klienSupabase = ambilKlienSupabase();
        if (klienSupabase) {
          try {
            await perbaruiKoreksiTipeCloud(
              klienSupabase,
              diperbarui.datasetCloudId,
              diperbarui,
              koreksiBaru,
            );
          } catch {
            setInfoPesan(
              `Koreksi tipe untuk kolom ${namaKolom} tersimpan di browser ini, tetapi sinkronisasi ke server gagal.`,
            );
            return;
          }
        }
      }

      setInfoPesan(
        `Koreksi tipe untuk kolom ${namaKolom} disimpan sebagai metadata (isi data tidak diubah).`,
      );
    } catch (err) {
      const pesan =
        err instanceof GalatPenyimpanan
          ? err.message
          : "Gagal menyimpan koreksi tipe ke browser.";
      setGalatPenyimpanan(pesan);
    }
  }

  async function hapusDataLokal(): Promise<void> {
    setGalatAksi("");
    setInfoPesan("");
    setSedangProses(true);
    generasiRef.current += 1;

    try {
      await hapusSemuaVersiProyek(pemilikId, proyekId);
      klienRef.current?.batal();
      setDaftar([]);
      setVersiAktifId(null);
      setVersiDiWorkerId(null);
      setPratinjauTertunda(null);
      setKonfirmasiHapus(false);
      setKonfirmasiHapusVersiId(null);
      setGalatPenyimpanan("");
      setInfoPesan("Semua versi data lokal di browser ini telah dihapus.");
    } catch (err) {
      const pesan =
        err instanceof GalatPenyimpanan
          ? err.message
          : "Gagal menghapus data lokal.";
      setGalatPenyimpanan(pesan);
    } finally {
      setSedangProses(false);
    }
  }

  async function bukaKonfirmasiHapusVersi(versi: VersiDataset): Promise<void> {
    setKonfirmasiHapusVersiId(versi.id);
    try {
      const dampak = await hitungDampakHapusVersi(
        pemilikId,
        proyekId,
        versi.id,
        versi.datasetCloudId,
      );
      setDampakHapusVersi(dampak);
    } catch {
      setDampakHapusVersi({ jumlahEksperimen: 0, jumlahModel: 0 });
    }
  }

  async function hapusVersiSatuan(target: VersiDataset): Promise<void> {
    setGalatAksi("");
    setInfoPesan("");
    setSedangProses(true);
    try {
      const klienSupabase = ambilKlienSupabase();
      if (proyekCloud && klienSupabase) {
        await hapusDatasetCloudLaluLokal(
          klienSupabase,
          pemilikId,
          proyekId,
          target,
        );
      } else {
        await hapusVersiTunggalLokal(
          pemilikId,
          proyekId,
          target.id,
          target.datasetCloudId,
        );
      }

      const sisa = daftar.filter((v) => v.id !== target.id);
      setDaftar(sisa);
      setKonfirmasiHapusVersiId(null);
      if (versiAktifId === target.id) {
        const pengganti = sisa.length > 0 ? sisa[sisa.length - 1] : null;
        setVersiAktifId(pengganti?.id ?? null);
        setVersiDiWorkerId(null);
      }
      setInfoPesan(`Versi ${target.nomor} (${target.namaFile}) telah dihapus.`);
    } catch (err) {
      setKonfirmasiHapusVersiId(null);
      setGalatAksi(
        err instanceof Error ? err.message : "Gagal menghapus versi data.",
      );
    } finally {
      setSedangProses(false);
    }
  }

  async function cobaLagiMesin(): Promise<void> {
    setGalatMuatMesin("");
    klienRef.current?.batal();
    const target = ulangiTargetRef.current;
    if (target?.jenis === "versi") {
      await muatVersiKeWorker(target.target);
      return;
    }
    if (target?.jenis === "kandidat") {
      await prosesKandidatCsv(target.opsi);
      return;
    }
    if (target?.jenis === "contoh") {
      await pakaiDataContoh();
      return;
    }
    const generasi = ++generasiRef.current;
    setSedangProses(true);
    try {
      await pastikanMesinSiap(generasi);
    } catch (err) {
      if (err instanceof GalatMesin) {
        setGalatMuatMesin(err.message);
      } else {
        setGalatMuatMesin("Gagal memuat mesin Python di browser.");
      }
    } finally {
      setSedangProses(false);
      setProgresMesin(null);
    }
  }

  if (proyekTidakDitemukan) {
    return (
      <section aria-labelledby="judul-layar-data">
        <h1
          id="judul-layar-data"
          className="m-0 mb-3 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
        >
          Proyek tidak ditemukan
        </h1>
        <div
          data-testid="proyek-tidak-ditemukan"
          className="rounded-panel bg-panel p-[18px]"
        >
          <p className="mt-0 mb-4 text-[14px] text-redup">
            Proyek tidak ditemukan. Pastikan alamat proyek benar atau buka dari
            daftar proyek milikmu.
          </p>
          <Link
            href="/proyek"
            className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
          >
            Kembali ke daftar proyek
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="judul-layar-data" className="min-w-0">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1
            id="judul-layar-data"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Data
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            {proyekCloud
              ? `Proyek ${proyekCloud.nama}. Berkas diolah di browser dan hanya metadata ringkas yang dikirim ke akun.`
              : "Unggah berkas CSV, ketik tabel manual, atau coba dengan data contoh. Berkas diolah di browser dan tidak dikirim ke server."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-lime">
            <span>Unggah CSV</span>
            <input
              ref={inputFileRef}
              type="file"
              accept=".csv,text/csv"
              disabled={sedangProses}
              data-testid="input-unggah-csv"
              onChange={(e) =>
                void tanganiPilihFile(e.target.files?.[0] ?? null)
              }
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={sedangProses}
            data-testid="tombol-data-contoh"
            onClick={() => void pakaiDataContoh()}
            className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Pakai data contoh
          </button>

          <button
            type="button"
            disabled={sedangProses}
            data-testid="tombol-mode-manual"
            onClick={() => setModeManual((prev) => !prev)}
            className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {modeManual ? "Tutup input manual" : "Ketik manual"}
          </button>
        </div>
      </header>

      <div className="grid min-w-0 gap-3">
        {/* Status lokasi penyimpanan dan pilihan desimal */}
        <div
          data-testid="status-lokasi"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-panel px-[18px] py-3.5"
        >
          <div className="min-w-0">
            {galatPenyimpanan ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-buruk">
                  <span className="inline-block h-2 w-2 rounded-[2px] bg-buruk" />
                  Gagal menyimpan ke browser
                </span>
                <span
                  data-testid="galat-penyimpanan"
                  className="text-[13px] text-buruk"
                >
                  {galatPenyimpanan}
                </span>
              </div>
            ) : daftar.length > 0 ? (
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-baik">
                    <span className="inline-block h-2 w-2 rounded-[2px] bg-baik" />
                    Tersimpan di browser ini
                  </span>
                  <span className="text-redup">
                    {proyekCloud
                      ? "Metadata tersinkron dengan akun"
                      : "Mode coba tanpa akun"}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-[12px] text-redup">
                  Data bisa hilang jika data browser dihapus. Penyimpanan berkas
                  cloud masih mati.
                </p>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-redup">
                    <span className="inline-block h-2 w-2 rounded-[2px] bg-redup" />
                    Belum ada data tersimpan
                  </span>
                  <span className="text-redup">
                    {proyekCloud
                      ? "Proyek tersambung ke akun"
                      : "Mode coba tanpa akun"}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-[12px] text-redup">
                  Berkas yang disimpan akan tersimpan di browser ini dan bisa
                  hilang jika data browser dihapus. Penyimpanan berkas cloud
                  masih mati.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[13px] text-redup">
              <span>Tanda desimal CSV</span>
              <select
                value={desimal}
                disabled={sedangProses}
                data-testid="pilih-desimal"
                onChange={(e) => setDesimal(e.target.value as "." | ",")}
                className="rounded-tombol border border-garis bg-naik px-2.5 py-1.5 text-[13px] text-teks"
              >
                <option value=".">Titik (.)</option>
                <option value=",">Koma (,)</option>
              </select>
            </label>

            {daftar.length > 0 && !konfirmasiHapus && (
              <button
                type="button"
                disabled={sedangProses}
                data-testid="tombol-hapus-data"
                onClick={() => setKonfirmasiHapus(true)}
                className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-buruk hover:border-buruk disabled:opacity-45"
              >
                Hapus data lokal
              </button>
            )}
          </div>
        </div>

        {/* Metadata cloud yang filenya ada di perangkat lain */}
        {datasetCloudTanpaLokal.length > 0 && (
          <div
            data-testid="info-file-perangkat-lain"
            className="rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px]"
          >
            <div className="font-medium text-awas">
              File ada di perangkat lain
            </div>
            <p className="mt-1 mb-2 text-redup">
              Metadata versi berikut tercatat di akunmu, tetapi isi berkas CSV
              belum ada di browser ini. Unggah ulang berkas yang sama untuk
              mencocokkan sidik SHA-256:
            </p>
            <ul className="m-0 list-disc pl-5 text-teks">
              {datasetCloudTanpaLokal.map((d) => (
                <li key={d.id}>
                  Versi {d.versi}: {d.nama} ({d.baris} baris, SHA-256{" "}
                  <code>{d.sidik_sha256.slice(0, 12)}</code>)
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Konfirmasi hapus */}
        {konfirmasiHapus && (
          <div
            role="alertdialog"
            aria-label="Konfirmasi hapus data lokal"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-buruk bg-panel px-[18px] py-3.5"
          >
            <p className="m-0 text-[13px] text-teks">
              Hapus semua versi data proyek ini dari browser? Tindakan ini tidak
              dapat dibatalkan.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="tombol-konfirmasi-hapus"
                onClick={() => void hapusDataLokal()}
                className="rounded-tombol border border-buruk bg-buruk px-3 py-1.5 text-[13px] font-medium text-tinta"
              >
                Ya, hapus semua
              </button>
              <button
                type="button"
                onClick={() => setKonfirmasiHapus(false)}
                className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {/* Progres pemuatan mesin */}
        {(progresMesin || sedangProses) && (
          <div
            role="status"
            data-testid="panel-progres-mesin"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-teks"
          >
            <span className="font-medium text-lime">Memproses: </span>
            <span data-testid="teks-progres-mesin">
              {progresMesin?.pesan ?? "Membaca dan membuat profil data..."}
            </span>
          </div>
        )}

        {/* Galat pemuatan mesin dengan tombol Coba lagi */}
        {galatMuatMesin && (
          <div
            role="alert"
            data-testid="panel-galat-mesin"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-buruk bg-panel px-[18px] py-3.5"
          >
            <p className="m-0 text-[13px] text-buruk">{galatMuatMesin}</p>
            <button
              type="button"
              data-testid="tombol-coba-lagi-mesin"
              onClick={() => void cobaLagiMesin()}
              className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta"
            >
              Coba lagi
            </button>
          </div>
        )}

        {/* Galat aksi CSV atau pesan info */}
        {galatAksi && (
          <div
            role="alert"
            data-testid="galat-aksi-data"
            className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
          >
            {galatAksi}
          </div>
        )}

        {infoPesan && (
          <div
            role="status"
            data-testid="info-pesan-data"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-teks"
          >
            {infoPesan}
          </div>
        )}

        {/* Editor input manual */}
        {modeManual && (
          <EditorTabelManual
            sedangProses={sedangProses}
            onPratinjau={(namaFile, csvTeks) =>
              void tanganiPratinjauManual(namaFile, csvTeks)
            }
            onTutup={() => setModeManual(false)}
          />
        )}

        {/* Pratinjau sebelum disimpan (tidak mengganti versi aktif) */}
        {pratinjauTertunda && (
          <div
            data-testid="panel-pratinjau-tertunda"
            className="min-w-0 rounded-panel border border-lime bg-panel p-[18px]"
          >
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 text-[15px] font-semibold text-teks">
                  Pratinjau sebelum disimpan: {pratinjauTertunda.namaFile}
                </h2>
                <p className="mt-1 mb-0 text-[13px] text-redup">
                  {formatAngka(pratinjauTertunda.profil.baris, 0)} baris,{" "}
                  {pratinjauTertunda.profil.jumlah_kolom} kolom, desimal{" "}
                  {pratinjauTertunda.desimal === "," ? "koma (,)" : "titik (.)"}
                  . Versi aktif belum berubah sampai kamu menekan Simpan.
                </p>
                <p className="mt-1 mb-0 text-[12px] text-redup">
                  SHA-256:{" "}
                  <code className="text-teks">
                    {pratinjauTertunda.sha256.slice(0, 16)}
                  </code>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sedangProses}
                  data-testid="tombol-simpan-versi"
                  onClick={() => void simpanPratinjau()}
                  className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:opacity-45"
                >
                  Simpan sebagai versi baru
                </button>
                <button
                  type="button"
                  disabled={sedangProses}
                  data-testid="tombol-batal-pratinjau"
                  onClick={() => void batalPratinjau()}
                  className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047]"
                >
                  Batal
                </button>
              </div>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Tabel pratinjau sebelum disimpan"
              className="max-w-full overflow-x-auto rounded-isi border border-garis bg-bidang"
            >
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-garis text-left text-redup">
                    {pratinjauTertunda.pratinjau.kolom.map((k) => (
                      <th
                        key={k}
                        className="px-2.5 py-2 font-medium whitespace-nowrap"
                      >
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pratinjauTertunda.pratinjau.baris
                    .slice(0, 15)
                    .map((r, ri) => (
                      <tr
                        key={`prat-${ri}`}
                        className="border-b border-garis last:border-0"
                      >
                        {r.map((sel, ci) => (
                          <td
                            key={`prat-${ri}-${ci}`}
                            className="px-2.5 py-2 whitespace-pre-wrap"
                          >
                            {sel === null ? (
                              <span className="text-awas">kosong</span>
                            ) : (
                              formatSel(sel)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Keadaan memuat awal atau keadaan kosong */}
        {memuatAwal || memuatAuth ? (
          <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
            Memeriksa data tersimpan di browser ini...
          </div>
        ) : !versiAktif ? (
          <div
            data-testid="keadaan-kosong-data"
            className="rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
              Belum ada berkas data
            </h2>
            <p className="m-0 max-w-[64ch] text-[14px] text-redup">
              Pilih berkas CSV dari laptopmu, ketik tabel manual, atau langsung
              klik Pakai data contoh untuk mencoba dengan data pelanggan
              sintetis.
            </p>
            <div className="mt-4 rounded-isi border border-garis bg-naik px-[14px] py-3 text-[13px] text-redup">
              Mendukung pemisah koma, titik koma, dan tab, pilihan desimal titik
              atau koma, hingga 10 MB dan 50.000 baris.
            </div>
          </div>
        ) : (
          <>
            {/* Ringkasan angka dari mesin/profil() */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-panel bg-panel p-[18px]">
                <div
                  data-testid="stat-baris"
                  className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks"
                >
                  {formatAngka(versiAktif.profil.baris, 0)}
                </div>
                <div className="text-[13px] text-redup">Baris</div>
              </div>

              <div className="rounded-panel bg-panel p-[18px]">
                <div
                  data-testid="stat-kolom"
                  className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks"
                >
                  {formatAngka(versiAktif.profil.jumlah_kolom, 0)}
                </div>
                <div className="text-[13px] text-redup">Kolom</div>
              </div>

              <div className="rounded-panel bg-panel p-[18px]">
                <div
                  data-testid="stat-kosong"
                  className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks"
                >
                  {formatAngka(hitungTotalKosong(versiAktif.profil), 0)}
                </div>
                <div className="text-[13px] text-redup">Sel kosong</div>
              </div>

              <div className="rounded-panel bg-panel p-[18px]">
                <div
                  data-testid="stat-duplikat"
                  className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks"
                >
                  {formatAngka(versiAktif.profil.duplikat, 0)}
                </div>
                <div className="text-[13px] text-redup">Baris kembar</div>
              </div>
            </div>

            {/* Riwayat versi data */}
            <div
              data-testid="panel-versi-data"
              className="min-w-0 rounded-panel bg-panel p-[18px]"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-teks">
                  Versi data ({daftar.length})
                </h2>
                <span
                  data-testid="versi-aktif-info"
                  className="text-[12px] text-redup"
                >
                  Aktif: Versi {versiAktif.nomor} ({versiAktif.namaFile})
                </span>
              </div>

              <div className="grid gap-2">
                {daftar.map((versi) => {
                  const aktif = versi.id === versiAktif.id;
                  const sedangKonfirmasiHapus =
                    konfirmasiHapusVersiId === versi.id;
                  const jumlahResep = versi.resep?.length ?? 0;
                  return (
                    <div
                      key={versi.id}
                      className={`rounded-isi border transition-colors ${
                        aktif
                          ? "border-lime bg-naik text-teks"
                          : "border-garis bg-bidang text-redup hover:border-[#4a5047] hover:text-teks"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={sedangProses}
                        data-testid={`versi-item-${versi.nomor}`}
                        data-sha256={versi.sha256}
                        data-versi-mesin={versi.versiMesin}
                        data-hash-mesin={versi.hashMesin ?? ""}
                        data-induk-id={versi.indukId ?? ""}
                        aria-current={aktif ? "true" : undefined}
                        onClick={() => void muatVersiKeWorker(versi)}
                        className="flex w-full flex-wrap items-center justify-between gap-2 border-0 bg-transparent px-3.5 py-2.5 text-left text-[13px] text-inherit"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-teks">
                            Versi {versi.nomor}: {versi.namaFile}
                          </div>
                          <div className="mt-0.5 text-[12px] text-redup">
                            {LABEL_ASAL[versi.asal]}
                            {jumlahResep > 0
                              ? ` (${jumlahResep} langkah resep)`
                              : ""}{" "}
                            | desimal{" "}
                            {versi.desimal === "," ? "koma (,)" : "titik (.)"} |{" "}
                            {formatAngka(versi.profil.baris, 0)} baris | mesin v
                            {versi.versiMesin}
                            {versi.hashMesin ? ` (${versi.hashMesin})` : ""} |{" "}
                            {formatWaktu(versi.waktuDibuat)}
                          </div>
                        </div>
                        <div className="text-right text-[12px] text-redup">
                          <div title={versi.sha256}>
                            SHA-256: {versi.sha256.slice(0, 12)}
                          </div>
                          {aktif && (
                            <div className="text-lime">
                              {versiDiWorkerId === versi.id
                                ? "Aktif dan siap di mesin"
                                : "Aktif"}
                            </div>
                          )}
                          {aktif && statusKontrakVersiAktif && (
                            <div
                              data-testid="status-kontrak-pada-data"
                              className={
                                statusKontrakVersiAktif.usang
                                  ? "text-awas"
                                  : statusKontrakVersiAktif.status === "ditolak"
                                    ? "text-buruk"
                                    : statusKontrakVersiAktif.status ===
                                        "peringatan"
                                      ? "text-awas"
                                      : "text-baik"
                              }
                            >
                              {statusKontrakVersiAktif.usang
                                ? "Status kontrak usang"
                                : `Kontrak: ${statusKontrakVersiAktif.status}`}
                            </div>
                          )}
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-garis/60 px-3.5 py-1.5 text-[12px]">
                        {sedangKonfirmasiHapus ? (
                          <>
                            <span
                              data-testid={`info-dampak-hapus-${versi.nomor}`}
                              className="text-awas"
                            >
                              Hapus Versi {versi.nomor}?
                              {dampakHapusVersi.jumlahEksperimen > 0 ||
                              dampakHapusVersi.jumlahModel > 0
                                ? ` ${dampakHapusVersi.jumlahEksperimen} eksperimen dan ${dampakHapusVersi.jumlahModel} model di browser ini juga akan ikut terhapus.`
                                : ""}
                            </span>
                            <button
                              type="button"
                              disabled={sedangProses}
                              data-testid={`konfirmasi-hapus-versi-${versi.nomor}`}
                              onClick={() => void hapusVersiSatuan(versi)}
                              className="rounded-tombol border border-buruk bg-buruk px-2.5 py-0.5 text-[11px] font-medium text-tinta"
                            >
                              Ya, hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setKonfirmasiHapusVersiId(null)}
                              className="rounded-tombol border border-garis bg-naik px-2.5 py-0.5 text-[11px] text-teks"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={sedangProses}
                            data-testid={`tombol-hapus-versi-${versi.nomor}`}
                            onClick={() => void bukaKonfirmasiHapusVersi(versi)}
                            className="rounded-tombol border border-garis bg-naik px-2.5 py-0.5 text-[11px] text-redup hover:border-buruk hover:text-buruk"
                          >
                            Hapus versi
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Profil tiap kolom dan koreksi tipe */}
            <div
              data-testid="panel-profil-kolom"
              className="min-w-0 rounded-panel bg-panel p-[18px]"
            >
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-teks">
                  Profil kolom
                </h2>
                <p className="m-0 text-[12px] text-redup">
                  Koreksi tipe disimpan sebagai metadata dan belum mengubah isi
                  data.
                </p>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel profil kolom"
                className="max-w-full overflow-x-auto"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-garis text-left text-redup">
                      <th className="px-2 py-2 font-medium whitespace-nowrap">
                        Kolom
                      </th>
                      <th className="px-2 py-2 font-medium whitespace-nowrap">
                        Tipe
                      </th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                        Kosong
                      </th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                        Unik
                      </th>
                      <th className="px-2 py-2 font-medium whitespace-nowrap">
                        Ringkasan
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {versiAktif.profil.kolom.map((k) => {
                      const tipeEfektif =
                        versiAktif.koreksiTipe[k.nama] ?? k.tipe;
                      const dikoreksi = Boolean(versiAktif.koreksiTipe[k.nama]);
                      const ringkasan =
                        k.min !== undefined && k.maks !== undefined
                          ? `min ${formatAngka(k.min, 2)}, maks ${formatAngka(k.maks, 2)}, rata-rata ${k.rata_rata !== undefined ? formatAngka(k.rata_rata, 2) : "-"}, pencilan ${k.pencilan ?? 0}`
                          : k.teratas
                            ? Object.entries(k.teratas)
                                .slice(0, 3)
                                .map(([v, n]) => `${v} (${n})`)
                                .join(", ")
                            : "";

                      return (
                        <tr
                          key={k.nama}
                          data-testid={`profil-kolom-${k.nama}`}
                          className="border-b border-garis last:border-0"
                        >
                          <td className="px-2 py-2 font-medium whitespace-nowrap text-teks">
                            {k.nama}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <select
                                aria-label={`Tipe kolom ${k.nama}`}
                                data-testid={`pilih-tipe-${k.nama}`}
                                value={tipeEfektif}
                                onChange={(e) =>
                                  void ubahKoreksiTipe(
                                    k.nama,
                                    e.target.value as TipeKolom,
                                  )
                                }
                                className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[13px] text-teks"
                              >
                                {DAFTAR_TIPE_KOLOM.map((opsi) => (
                                  <option key={opsi} value={opsi}>
                                    {LABEL_TIPE[opsi]}
                                  </option>
                                ))}
                              </select>
                              {dikoreksi && (
                                <span
                                  data-testid={`tanda-koreksi-${k.nama}`}
                                  className="text-[12px] text-awas"
                                >
                                  dikoreksi
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right whitespace-nowrap text-teks">
                            {k.kosong} ({k.kosong_persen}%)
                          </td>
                          <td className="px-2 py-2 text-right whitespace-nowrap text-teks">
                            {formatAngka(k.unik, 0)}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap text-redup">
                            {ringkasan}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pratinjau isi data versi aktif */}
            <div
              data-testid="panel-pratinjau-aktif"
              className="min-w-0 rounded-panel bg-panel p-[18px]"
            >
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-teks">
                  {versiAktif.namaFile}
                </h2>
                <span className="text-[12px] text-redup">
                  Menampilkan {versiAktif.pratinjau.baris.length} dari{" "}
                  {formatAngka(versiAktif.pratinjau.total_baris, 0)} baris
                </span>
              </div>

              {kolomPribadi.size > 0 && (
                <p
                  data-testid="info-penyamaran-data"
                  className="mt-0 mb-3 rounded-isi border border-garis bg-naik px-3 py-2 text-[12px] text-awas"
                >
                  Kolom data pribadi ({Array.from(kolomPribadi).join(", ")})
                  disamarkan. Penyamaran hanya di tampilan; file asli di browser
                  tidak berubah.
                </p>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel pratinjau data aktif"
                className="max-w-full overflow-x-auto"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-garis text-left text-redup">
                      {versiAktif.pratinjau.kolom.map((k) => (
                        <th
                          key={k}
                          className="px-2 py-2 font-medium whitespace-nowrap"
                        >
                          {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {versiAktif.pratinjau.baris.map((row, rIdx) => (
                      <tr
                        key={`aktif-${rIdx}`}
                        className="border-b border-garis last:border-0"
                      >
                        {row.map((sel, cIdx) => {
                          const namaKolom = versiAktif.pratinjau.kolom[cIdx];
                          const disamarkan =
                            namaKolom && kolomPribadi.has(namaKolom);
                          return (
                            <td
                              key={`aktif-${rIdx}-${cIdx}`}
                              className="px-2 py-2 whitespace-pre-wrap text-teks"
                            >
                              {sel === null ? (
                                <span className="text-awas">kosong</span>
                              ) : disamarkan ? (
                                <span
                                  data-testid={`sel-samaran-${namaKolom}`}
                                  className="text-redup"
                                >
                                  *** (disamarkan)
                                </span>
                              ) : (
                                formatSel(sel)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
