"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { adalahUuid } from "@/lib/auth/tujuan";
import { ambilKolomDataPribadi } from "@/lib/kontrak/validasi";
import { KlienMesin } from "@/lib/mesin/klien";
import { VERSI_MESIN_AWAL } from "@/lib/mesin/versi";
import {
  GalatMesin,
  type FormatTanggalResep,
  type HasilTerapkanResep,
  type KolomTargetResep,
  type LangkahResep,
  type NilaiSel,
  type ProgresWorker,
  type SaranResep,
  type TipeUbahResep,
} from "@/lib/mesin/tipe";
import {
  GalatPenyimpanan,
  daftarKontrakLokal,
  daftarVersi,
  hitungSha256,
  simpanVersiBaru,
  tandaiDatasetCloudId,
  type KontrakRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import {
  adalahKolomPribadi,
  formatKolomTarget,
  hitungKoreksiTipeSetelahResep,
  kolomSeragamkanTanpaRapikanSpasi,
  labelLangkahResep,
  langkahKenaKolomPribadi,
  resepBerisiPenanda,
  resepPunyaLangkahPribadiDisamarkan,
  ringkasanLaporanResep,
  sanitasiResepUntukCloud,
} from "@/lib/resep/sanitasi";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  ambilDaftarKontrakCloud,
  cloudKeKontrakRekaman,
} from "@/lib/supabase/kontrak";
import {
  ambilDatasetProyekCloud,
  ambilProyekById,
  simpanMetadataDatasetCloud,
  type DatasetCloud,
  type ProyekCloud,
} from "@/lib/supabase/proyek";
import { buatPayloadDatasetMetadata } from "@/lib/supabase/sanitasi";

interface PropsHalamanBersihkanKlien {
  proyekId: string;
}

interface ItemLangkahUi {
  id: string;
  langkah: LangkahResep;
  urutanSaran?: number;
}

type JenisLangkahManual =
  | "rapikan_spasi"
  | "ubah_tipe"
  | "isi_kosong"
  | "hapus_baris_kosong"
  | "hapus_duplikat"
  | "seragamkan";

function salinLangkah(l: LangkahResep): LangkahResep {
  return JSON.parse(JSON.stringify(l)) as LangkahResep;
}

function salinDaftarLangkah(items: ItemLangkahUi[]): ItemLangkahUi[] {
  return items.map((x) => ({
    id: x.id,
    urutanSaran: x.urutanSaran,
    langkah: salinLangkah(x.langkah),
  }));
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

export function HalamanBersihkanKlien({
  proyekId,
}: PropsHalamanBersihkanKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const versiDiWorkerRef = useRef<string | null>(null);
  const versiMesinRef = useRef<string>(VERSI_MESIN_AWAL);
  const hashMesinRef = useRef<string>("");
  const generasiRef = useRef<number>(0);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] = useState(false);

  const [daftarVersiData, setDaftarVersiData] = useState<VersiDataset[]>([]);
  const [datasetCloud, setDatasetCloud] = useState<DatasetCloud[]>([]);
  const [kontrakProyek, setKontrakProyek] = useState<KontrakRekaman[]>([]);
  const [versiSumberId, setVersiSumberId] = useState<string | null>(null);

  // Saran dari mesin (dapat diubah parameternya sebelum disetujui)
  const [daftarSaran, setDaftarSaran] = useState<SaranResep[]>([]);
  const [saranSudahDimuatUntukId, setSaranSudahDimuatUntukId] = useState<
    string | null
  >(null);

  // Daftar resep aktif + tumpukan urungkan/ulangi
  const [resepUi, setResepUi] = useState<ItemLangkahUi[]>([]);
  const [tumpukanUrungkan, setTumpukanUrungkan] = useState<ItemLangkahUi[][]>(
    [],
  );
  const [tumpukanUlangi, setTumpukanUlangi] = useState<ItemLangkahUi[][]>([]);

  // State form tambah langkah manual
  const [jenisManual, setJenisManual] =
    useState<JenisLangkahManual>("rapikan_spasi");
  const [kolomManual, setKolomManual] = useState<string>("__semua__");
  const [keManual, setKeManual] = useState<TipeUbahResep>("desimal");
  const [desimalManual, setDesimalManual] = useState<"." | ",">(".");
  const [formatTanggalManual, setFormatTanggalManual] =
    useState<FormatTanggalResep>("hari_dulu");
  const [nilaiIsiManual, setNilaiIsiManual] = useState<string>("");
  const [dariManual, setDariManual] = useState<string>("");
  const [menjadiManual, setMenjadiManual] = useState<string>("");
  const [infoBiarkanKeModel, setInfoBiarkanKeModel] = useState<boolean>(false);

  // Hasil pratinjau, konfirmasi gagal, dan retry simpan cloud
  const [hasilPratinjau, setHasilPratinjau] =
    useState<HasilTerapkanResep | null>(null);
  const [konfirmasiGagal, setKonfirmasiGagal] = useState<{
    totalGagal: number;
    rincian: string[];
  } | null>(null);
  const [simpanCloudTertunda, setSimpanCloudTertunda] =
    useState<VersiDataset | null>(null);

  // Status proses & pesan
  const [memuatAwal, setMemuatAwal] = useState<boolean>(true);
  const [sedangProses, setSedangProses] = useState<boolean>(false);
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [galat, setGalat] = useState<string>("");
  const [infoPesan, setInfoPesan] = useState<string>("");
  const [peringatanCloud, setPeringatanCloud] = useState<string>("");

  const versiSumber = useMemo(
    () =>
      daftarVersiData.find((v) => v.id === versiSumberId) ??
      (daftarVersiData.length > 0
        ? daftarVersiData[daftarVersiData.length - 1]
        : null),
    [daftarVersiData, versiSumberId],
  );

  const semuaKolom = useMemo(
    () => (versiSumber ? versiSumber.profil.kolom.map((k) => k.nama) : []),
    [versiSumber],
  );

  const kolomPribadiKontrak = useMemo(() => {
    const hasil = new Set<string>();
    const aktif = kontrakProyek.find((k) => k.status === "aktif");
    const acuan = aktif ?? kontrakProyek[0] ?? null;
    if (acuan) {
      for (const c of ambilKolomDataPribadi(acuan.isi)) {
        hasil.add(c);
      }
    }
    return hasil;
  }, [kontrakProyek]);

  const resepAktif = useMemo(() => resepUi.map((x) => x.langkah), [resepUi]);

  const kolomSeragamkanTanpaSpasi = useMemo(
    () => kolomSeragamkanTanpaRapikanSpasi(resepAktif, semuaKolom),
    [resepAktif, semuaKolom],
  );

  const adaLangkahPribadiDisamarkan = useMemo(
    () =>
      resepPunyaLangkahPribadiDisamarkan(
        resepAktif,
        semuaKolom,
        kolomPribadiKontrak,
      ),
    [resepAktif, semuaKolom, kolomPribadiKontrak],
  );

  const riwayatCloudBertanda = useMemo(() => {
    const cloudIdLokal = new Set(
      daftarVersiData.map((v) => v.datasetCloudId).filter(Boolean),
    );
    return datasetCloud.filter(
      (d) =>
        Array.isArray(d.resep) &&
        d.resep.length > 0 &&
        (resepBerisiPenanda(d.resep) || !cloudIdLokal.has(d.id)),
    );
  }, [daftarVersiData, datasetCloud]);

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
      versiDiWorkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      generasiRef.current += 1;
      klienRef.current?.batal();
      versiDiWorkerRef.current = null;
      Promise.resolve().then(() => {
        setDaftarVersiData([]);
        setDatasetCloud([]);
        setKontrakProyek([]);
        setVersiSumberId(null);
        setDaftarSaran([]);
        setSaranSudahDimuatUntukId(null);
        setResepUi([]);
        setTumpukanUrungkan([]);
        setTumpukanUlangi([]);
        setHasilPratinjau(null);
        setKonfirmasiGagal(null);
        setSimpanCloudTertunda(null);
      });
    }
  }, [pemilikId]);

  function ambilKlien(): KlienMesin {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }

  const pastikanDataSumberDiWorker = useCallback(
    async (
      target: VersiDataset,
      generasi: number,
    ): Promise<KlienMesin | null> => {
      const klien = ambilKlien();
      if (!klien.siap) {
        setProgres({
          tahap: "muat",
          pesan: "Menyiapkan mesin Python di browser...",
        });
        const infoMuat = await klien.muat((p) => {
          if (generasi === generasiRef.current) {
            setProgres(p);
          }
        });
        if (generasi !== generasiRef.current) {
          return null;
        }
        versiMesinRef.current = infoMuat.versi.racik_mesin;
        hashMesinRef.current = infoMuat.versi.hash_mesin;
        versiDiWorkerRef.current = null;
      }

      if (!klien.punyaData || versiDiWorkerRef.current !== target.id) {
        setProgres({
          tahap: "baca",
          pesan: `Membaca Versi ${target.nomor} (${target.namaFile}) ke mesin...`,
        });
        await klien.baca(target.bytes, target.desimal);
        if (generasi !== generasiRef.current) {
          return null;
        }
        versiDiWorkerRef.current = target.id;
      }

      return klien;
    },
    [],
  );

  const muatSaranUntukVersi = useCallback(
    async (target: VersiDataset) => {
      const generasi = ++generasiRef.current;
      setSedangProses(true);
      setGalat("");

      try {
        const klien = await pastikanDataSumberDiWorker(target, generasi);
        if (!klien || generasi !== generasiRef.current) {
          return;
        }

        const saran = await klien.sarankanResep((p) => {
          if (generasi === generasiRef.current) {
            setProgres(p);
          }
        });
        if (generasi !== generasiRef.current) {
          return;
        }

        setDaftarSaran(saran);
        setSaranSudahDimuatUntukId(target.id);
      } catch (err) {
        if (generasi !== generasiRef.current) {
          return;
        }
        if (err instanceof GalatMesin && err.kode === "dibatalkan") {
          setInfoPesan("Pemuatan saran dibatalkan.");
        } else {
          setGalat(
            err instanceof Error
              ? err.message
              : "Gagal menyusun saran pembersihan.",
          );
        }
      } finally {
        if (generasi === generasiRef.current) {
          setSedangProses(false);
          setProgres(null);
        }
      }
    },
    [pastikanDataSumberDiWorker],
  );

  const muatDataHalaman = useCallback(async () => {
    setMemuatAwal(true);
    setProyekTidakDitemukan(false);
    setProyekCloud(null);
    setGalat("");

    let proyekAktifCloud: ProyekCloud | null = null;
    const klienSupabase = ambilKlienSupabase();

    if (adalahUuid(proyekId)) {
      if (!pengguna || !klienSupabase) {
        setProyekTidakDitemukan(true);
        setMemuatAwal(false);
        return;
      }
      try {
        proyekAktifCloud = await ambilProyekById(klienSupabase, proyekId);
        if (!proyekAktifCloud) {
          setProyekTidakDitemukan(true);
          setMemuatAwal(false);
          return;
        }
        setProyekCloud(proyekAktifCloud);
      } catch {
        setProyekTidakDitemukan(true);
        setMemuatAwal(false);
        return;
      }
    }

    try {
      const lokalVersi = await daftarVersi(pemilikId, proyekId);
      setDaftarVersiData(lokalVersi);

      if (proyekAktifCloud && klienSupabase) {
        const [kc, dc] = await Promise.all([
          ambilDaftarKontrakCloud(klienSupabase, proyekAktifCloud.id),
          ambilDatasetProyekCloud(klienSupabase, proyekAktifCloud.id),
        ]);
        setKontrakProyek(
          kc.map((row) => cloudKeKontrakRekaman(pemilikId, row)),
        );
        setDatasetCloud(dc);
      } else {
        const kl = await daftarKontrakLokal(pemilikId, proyekId);
        setKontrakProyek(kl);
        setDatasetCloud([]);
      }

      if (lokalVersi.length > 0) {
        const terbaru = lokalVersi[lokalVersi.length - 1];
        setVersiSumberId((prev) =>
          prev && lokalVersi.some((v) => v.id === prev) ? prev : terbaru.id,
        );
      } else {
        setVersiSumberId(null);
      }
    } catch (err) {
      setGalat(
        err instanceof Error ? err.message : "Gagal memuat data proyek.",
      );
    } finally {
      setMemuatAwal(false);
    }
  }, [pemilikId, pengguna, proyekId]);

  useEffect(() => {
    if (memuatAuth) {
      return;
    }
    let aktif = true;
    Promise.resolve().then(async () => {
      if (aktif) {
        await muatDataHalaman();
      }
    });
    return () => {
      aktif = false;
    };
  }, [memuatAuth, muatDataHalaman]);

  // Muat daftar saran (hanya saran, tidak menjalankan langkah otomatis) saat versi sumber siap.
  useEffect(() => {
    if (
      memuatAwal ||
      !versiSumber ||
      saranSudahDimuatUntukId === versiSumber.id
    ) {
      return;
    }
    let aktif = true;
    Promise.resolve().then(async () => {
      if (aktif) {
        await muatSaranUntukVersi(versiSumber);
      }
    });
    return () => {
      aktif = false;
    };
  }, [memuatAwal, versiSumber, saranSudahDimuatUntukId, muatSaranUntukVersi]);

  function ubahVersiSumber(idBaru: string): void {
    if (idBaru === versiSumber?.id) {
      return;
    }
    generasiRef.current += 1;
    setVersiSumberId(idBaru);
    setDaftarSaran([]);
    setSaranSudahDimuatUntukId(null);
    setResepUi([]);
    setTumpukanUrungkan([]);
    setTumpukanUlangi([]);
    setHasilPratinjau(null);
    setKonfirmasiGagal(null);
    setGalat("");
    setInfoPesan("");
  }

  function catatPerubahanResep(baru: ItemLangkahUi[]): void {
    setTumpukanUrungkan((prev) => [...prev, salinDaftarLangkah(resepUi)]);
    setTumpukanUlangi([]);
    setResepUi(baru);
    setHasilPratinjau(null);
    setKonfirmasiGagal(null);
    setGalat("");
  }

  function urungkanLangkah(): void {
    if (tumpukanUrungkan.length === 0) {
      return;
    }
    const sebelumnya = tumpukanUrungkan[tumpukanUrungkan.length - 1];
    setTumpukanUrungkan((prev) => prev.slice(0, -1));
    setTumpukanUlangi((prev) => [...prev, salinDaftarLangkah(resepUi)]);
    setResepUi(sebelumnya);
    setHasilPratinjau(null);
    setKonfirmasiGagal(null);
  }

  function ulangiLangkah(): void {
    if (tumpukanUlangi.length === 0) {
      return;
    }
    const berikutnya = tumpukanUlangi[tumpukanUlangi.length - 1];
    setTumpukanUlangi((prev) => prev.slice(0, -1));
    setTumpukanUrungkan((prev) => [...prev, salinDaftarLangkah(resepUi)]);
    setResepUi(berikutnya);
    setHasilPratinjau(null);
    setKonfirmasiGagal(null);
  }

  function ubahSaranDiIndeks(
    indeks: number,
    pengubah: (langkah: LangkahResep) => LangkahResep,
  ): void {
    setDaftarSaran((prev) =>
      prev.map((item, idx) =>
        idx === indeks ? { ...item, langkah: pengubah(item.langkah) } : item,
      ),
    );
  }

  function setujuiSaran(indeksSaran: number): void {
    const saran = daftarSaran[indeksSaran];
    if (!saran) {
      return;
    }
    if (resepUi.some((x) => x.urutanSaran === indeksSaran)) {
      return;
    }

    if (
      saran.langkah.jenis === "seragamkan" &&
      Object.keys(saran.langkah.peta ?? {}).length === 0
    ) {
      setGalat(
        "Daftar pasangan seragamkan kosong. Sisakan minimal satu pasangan sebelum menyetujui.",
      );
      return;
    }

    const itemBaru: ItemLangkahUi = {
      id: crypto.randomUUID(),
      langkah: salinLangkah(saran.langkah),
      urutanSaran: indeksSaran,
    };

    // Masukkan sesuai urutan dari sarankan_resep, bukan urutan klik pengguna.
    const salinan = salinDaftarLangkah(resepUi);
    let posisiSisip = salinan.length;
    for (let i = 0; i < salinan.length; i += 1) {
      const u = salinan[i].urutanSaran;
      if (u !== undefined && u > indeksSaran) {
        posisiSisip = i;
        break;
      }
    }
    salinan.splice(posisiSisip, 0, itemBaru);
    catatPerubahanResep(salinan);
    setInfoPesan("");
  }

  function ubahLangkahDiResep(
    idItem: string,
    pengubah: (langkah: LangkahResep) => LangkahResep,
  ): void {
    const baru = resepUi.map((item) =>
      item.id === idItem
        ? { ...item, langkah: pengubah(salinLangkah(item.langkah)) }
        : item,
    );
    catatPerubahanResep(baru);
  }

  function hapusLangkahDiResep(idItem: string): void {
    catatPerubahanResep(resepUi.filter((item) => item.id !== idItem));
  }

  function geserLangkah(indeks: number, arah: -1 | 1): void {
    const target = indeks + arah;
    if (target < 0 || target >= resepUi.length) {
      return;
    }
    const salinan = salinDaftarLangkah(resepUi);
    const [dipindah] = salinan.splice(indeks, 1);
    salinan.splice(target, 0, dipindah);
    catatPerubahanResep(salinan);
  }

  function tambahLangkahManual(): void {
    setGalat("");
    setInfoPesan("");
    setInfoBiarkanKeModel(false);

    const targetKolom: KolomTargetResep =
      kolomManual === "__semua__" ? null : kolomManual;

    let langkahBaru: LangkahResep;

    if (jenisManual === "rapikan_spasi") {
      langkahBaru = { jenis: "rapikan_spasi", kolom: targetKolom };
    } else if (jenisManual === "hapus_baris_kosong") {
      langkahBaru = { jenis: "hapus_baris_kosong", kolom: targetKolom };
    } else if (jenisManual === "hapus_duplikat") {
      langkahBaru = { jenis: "hapus_duplikat", kolom: targetKolom };
    } else if (jenisManual === "ubah_tipe") {
      if (!targetKolom) {
        setGalat("Pilih satu kolom untuk langkah ubah tipe.");
        return;
      }
      langkahBaru = {
        jenis: "ubah_tipe",
        kolom: targetKolom,
        ke: keManual,
        ...(keManual === "desimal" || keManual === "bilangan_bulat"
          ? { desimal: desimalManual }
          : {}),
        ...(keManual === "tanggal" ? { format: formatTanggalManual } : {}),
      };
    } else if (jenisManual === "isi_kosong") {
      if (!targetKolom) {
        setGalat("Pilih satu kolom untuk langkah isi kosong.");
        return;
      }
      if (!nilaiIsiManual.trim()) {
        setGalat("Isi nilai pengganti terlebih dahulu.");
        return;
      }
      langkahBaru = {
        jenis: "isi_kosong",
        kolom: targetKolom,
        nilai: nilaiIsiManual.trim(),
        desimal: desimalManual,
      };
    } else {
      if (!targetKolom) {
        setGalat("Pilih satu kolom untuk langkah seragamkan.");
        return;
      }
      if (!dariManual.trim() || !menjadiManual.trim()) {
        setGalat("Isi nilai asal (dari) dan nilai tujuan (menjadi).");
        return;
      }
      langkahBaru = {
        jenis: "seragamkan",
        kolom: targetKolom,
        peta: { [dariManual.trim()]: menjadiManual.trim() },
      };
    }

    catatPerubahanResep([
      ...salinDaftarLangkah(resepUi),
      { id: crypto.randomUUID(), langkah: langkahBaru },
    ]);
    setNilaiIsiManual("");
    setDariManual("");
    setMenjadiManual("");
  }

  function validasiSebelumJalankan(): boolean {
    if (!versiSumber) {
      setGalat("Belum ada data sumber untuk dibersihkan.");
      return false;
    }
    if (resepAktif.length === 0) {
      setGalat("Tambahkan atau setujui minimal satu langkah resep.");
      return false;
    }
    if (resepBerisiPenanda(resepAktif)) {
      setGalat(
        "Resep berisi penanda data pribadi yang disamarkan sehingga tidak bisa dijalankan.",
      );
      return false;
    }
    for (let i = 0; i < resepAktif.length; i += 1) {
      const l = resepAktif[i];
      if (l.jenis === "seragamkan") {
        const entri = Object.entries(l.peta ?? {});
        if (entri.length === 0 || entri.some(([, v]) => !v.trim())) {
          setGalat(
            `Langkah ${i + 1} (seragamkan): pastikan minimal ada satu pasangan dan nilai tujuan tidak kosong.`,
          );
          return false;
        }
      }
      if (l.jenis === "isi_kosong" && !(l.nilai ?? "").trim()) {
        setGalat(`Langkah ${i + 1} (isi kosong): nilai pengganti wajib diisi.`);
        return false;
      }
    }
    return true;
  }

  async function jalankanPratinjau(): Promise<HasilTerapkanResep | null> {
    setGalat("");
    setInfoPesan("");
    setKonfirmasiGagal(null);
    if (!validasiSebelumJalankan() || !versiSumber) {
      return null;
    }

    const generasi = ++generasiRef.current;
    setSedangProses(true);

    try {
      const klien = await pastikanDataSumberDiWorker(versiSumber, generasi);
      if (!klien || generasi !== generasiRef.current) {
        return null;
      }

      const hasil = await klien.terapkanResep(resepAktif, "pratinjau", (p) => {
        if (generasi === generasiRef.current) {
          setProgres(p);
        }
      });
      if (generasi !== generasiRef.current) {
        return null;
      }

      setHasilPratinjau(hasil);
      return hasil;
    } catch (err) {
      if (generasi !== generasiRef.current) {
        return null;
      }
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Pratinjau resep dibatalkan.");
      } else {
        setGalat(
          err instanceof Error
            ? err.message
            : "Gagal menjalankan pratinjau resep.",
        );
      }
      return null;
    } finally {
      if (generasi === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  }

  async function sinkronkanVersiBersihKeCloud(
    versiBaru: VersiDataset,
    indukCloudId: string | null,
  ): Promise<VersiDataset> {
    const klienSupabase = ambilKlienSupabase();
    if (!proyekCloud || !pengguna || !klienSupabase) {
      return versiBaru;
    }

    const kolomVersi = versiBaru.profil.kolom.map((k) => k.nama);
    const resepCloud = sanitasiResepUntukCloud(
      versiBaru.resep ?? [],
      kolomVersi,
      kolomPribadiKontrak,
    );

    const payload = buatPayloadDatasetMetadata({
      id: versiBaru.calonCloudId,
      proyekId: proyekCloud.id,
      namaFile: versiBaru.namaFile,
      versi: versiBaru.nomor,
      indukId: indukCloudId,
      sha256: versiBaru.sha256,
      profil: versiBaru.profil,
      desimal: versiBaru.desimal,
      asal: versiBaru.asal,
      koreksiTipe: versiBaru.koreksiTipe,
      versiMesin: versiBaru.versiMesin,
      hashMesin: versiBaru.hashMesin ?? "",
      resep: resepCloud,
    });

    const cloud = await simpanMetadataDatasetCloud(klienSupabase, payload);
    const diperbarui = await tandaiDatasetCloudId(
      pemilikId,
      versiBaru.id,
      cloud.id,
    );
    setDatasetCloud((prev) => {
      const tanpa = prev.filter((d) => d.id !== cloud.id);
      return [...tanpa, cloud];
    });
    return diperbarui;
  }

  async function simpanVersiHasil(sudahKonfirmasiGagal: boolean): Promise<void> {
    setGalat("");
    setInfoPesan("");
    setPeringatanCloud("");
    if (!validasiSebelumJalankan() || !versiSumber) {
      return;
    }

    // Jika belum konfirmasi nilai gagal, periksa dulu lewat pratinjau.
    if (!sudahKonfirmasiGagal) {
      const pratinjau = hasilPratinjau ?? (await jalankanPratinjau());
      if (!pratinjau) {
        return;
      }
      if (pratinjau.sama_dengan_awal) {
        setInfoPesan(
          "Hasil resep sama persis dengan data awal. Tidak membuat versi data baru.",
        );
        return;
      }
      const ringkas = ringkasanLaporanResep(pratinjau.laporan);
      if (ringkas.totalGagal > 0) {
        const rincian = pratinjau.laporan
          .filter((l) => l.gagal > 0)
          .map((l) => {
            const lResep = resepAktif[l.langkah - 1];
            const namaKolom = lResep ? formatKolomTarget(lResep.kolom) : "-";
            return `Langkah ${l.langkah} (${namaKolom}): ${l.gagal} nilai gagal diubah (contoh baris: ${l.contoh_gagal.join(", ")})`;
          });
        setKonfirmasiGagal({
          totalGagal: ringkas.totalGagal,
          rincian,
        });
        return;
      }
    }

    setKonfirmasiGagal(null);
    const generasi = ++generasiRef.current;
    setSedangProses(true);

    try {
      const klien = await pastikanDataSumberDiWorker(versiSumber, generasi);
      if (!klien || generasi !== generasiRef.current) {
        return;
      }

      const hasil = await klien.terapkanResep(resepAktif, "simpan", (p) => {
        if (generasi === generasiRef.current) {
          setProgres(p);
        }
      });
      if (generasi !== generasiRef.current) {
        return;
      }

      setHasilPratinjau(hasil);

      if (hasil.sama_dengan_awal) {
        setInfoPesan(
          "Hasil resep sama persis dengan data awal. Tidak membuat versi data baru.",
        );
        return;
      }

      if (!hasil.csv_bytes) {
        setGalat("Berkas hasil resep tidak tersedia untuk disimpan.");
        return;
      }

      const sha256 = await hitungSha256(hasil.csv_bytes);
      if (generasi !== generasiRef.current) {
        return;
      }

      const koreksiBaru = hitungKoreksiTipeSetelahResep(
        versiSumber.koreksiTipe,
        resepAktif,
        semuaKolom,
      );
      const calonCloudId = crypto.randomUUID();

      // 1. Simpan versi baru di IndexedDB lebih dulu (data lama tetap utuh).
      let versiBaru = await simpanVersiBaru({
        pemilikId,
        proyekId,
        namaFile: versiSumber.namaFile,
        desimal: ".",
        asal: "bersihkan",
        waktuDibuat: new Date().toISOString(),
        sha256,
        versiMesin: versiMesinRef.current,
        hashMesin: hashMesinRef.current,
        indukId: versiSumber.id,
        resep: resepAktif,
        calonCloudId,
        bytes: hasil.csv_bytes,
        profil: hasil.profil,
        pratinjau: hasil.pratinjau,
        koreksiTipe: koreksiBaru,
      });

      if (generasi !== generasiRef.current) {
        return;
      }

      // 2. Jika proyek akun, kirim metadata + resep tersanitasi ke Supabase dengan UUID tetap.
      if (proyekCloud && pengguna) {
        try {
          versiBaru = await sinkronkanVersiBersihKeCloud(
            versiBaru,
            versiSumber.datasetCloudId ?? null,
          );
          setSimpanCloudTertunda(null);
        } catch {
          setSimpanCloudTertunda(versiBaru);
          setPeringatanCloud(
            `Versi ${versiBaru.nomor} sudah tersimpan di browser ini, tetapi metadata belum terkirim ke server. Kamu bisa mencoba kirim ulang tanpa membuat versi kembar.`,
          );
        }
      }

      setDaftarVersiData((prev) => [...prev, versiBaru]);
      setInfoPesan(
        `Berhasil menyimpan Versi ${versiBaru.nomor} (${versiBaru.profil.baris.toLocaleString("id-ID")} baris, SHA-256 ${versiBaru.sha256.slice(0, 12)}). Versi ${versiSumber.nomor} tidak berubah dan versi baru belum memiliki hasil pemeriksaan kontrak.`,
      );
    } catch (err) {
      if (generasi !== generasiRef.current) {
        return;
      }
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Penyimpanan resep dibatalkan.");
      } else if (err instanceof GalatPenyimpanan) {
        setGalat(err.message);
      } else {
        setGalat(
          err instanceof Error
            ? err.message
            : "Gagal menyimpan versi data hasil pembersihan.",
        );
      }
    } finally {
      if (generasi === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  }

  async function ulangiSimpanMetadataCloud(): Promise<void> {
    if (!simpanCloudTertunda || !proyekCloud) {
      return;
    }
    setSedangProses(true);
    setPeringatanCloud("");
    setGalat("");
    try {
      const indukVersi = daftarVersiData.find(
        (v) => v.id === simpanCloudTertunda.indukId,
      );
      const diperbarui = await sinkronkanVersiBersihKeCloud(
        simpanCloudTertunda,
        indukVersi?.datasetCloudId ?? null,
      );
      setDaftarVersiData((prev) =>
        prev.map((v) => (v.id === diperbarui.id ? diperbarui : v)),
      );
      setSimpanCloudTertunda(null);
      setInfoPesan(
        `Metadata Versi ${diperbarui.nomor} berhasil dikirim ke server tanpa membuat kembaran.`,
      );
    } catch {
      setPeringatanCloud(
        "Pengiriman ulang metadata ke server masih gagal. Data lokal di browser ini tetap aman.",
      );
    } finally {
      setSedangProses(false);
    }
  }

  function batalkanProses(): void {
    generasiRef.current += 1;
    klienRef.current?.batal();
    versiDiWorkerRef.current = null;
    setSedangProses(false);
    setProgres(null);
    setInfoPesan(
      "Proses dibatalkan. Worker direset dan akan membaca ulang data sumber pada aksi berikutnya.",
    );
  }

  const ringkasan = hasilPratinjau
    ? ringkasanLaporanResep(hasilPratinjau.laporan)
    : null;

  if (proyekTidakDitemukan) {
    return (
      <section aria-labelledby="judul-bersihkan">
        <h1
          id="judul-bersihkan"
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
    <section aria-labelledby="judul-bersihkan" className="min-w-0">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1
            id="judul-bersihkan"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Bersihkan
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            Setiap langkah dicatat sebagai resep yang selalu dihitung ulang dari
            data awal. Data asli tidak pernah ditimpa.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {versiSumber && (
            <>
              <button
                type="button"
                disabled={sedangProses || resepAktif.length === 0}
                data-testid="tombol-pratinjau-resep"
                onClick={() => void jalankanPratinjau()}
                className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047] disabled:opacity-45"
              >
                Pratinjau resep
              </button>
              <button
                type="button"
                disabled={sedangProses || resepAktif.length === 0}
                data-testid="tombol-terapkan-resep"
                onClick={() => void simpanVersiHasil(false)}
                className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:opacity-45"
              >
                Terapkan resep
              </button>
            </>
          )}
        </div>
      </header>

      <div className="grid min-w-0 gap-3">
        {(sedangProses || progres) && (
          <div
            role="status"
            data-testid="progres-bersihkan"
            className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-garis bg-panel px-[18px] py-3 text-[13px] text-teks"
          >
            <div>
              <span className="font-medium text-lime">Memproses: </span>
              <span>
                {progres?.pesan ?? "Menjalankan perhitungan di browser..."}
              </span>
              <span className="ml-2 text-[12px] text-redup">
                (Data besar bisa membutuhkan sekitar 10 detik)
              </span>
            </div>
            <button
              type="button"
              data-testid="tombol-batal-bersihkan"
              onClick={batalkanProses}
              className="rounded-tombol border border-buruk bg-naik px-3 py-1 text-[12px] font-medium text-buruk"
            >
              Batalkan
            </button>
          </div>
        )}

        {galat && (
          <div
            role="alert"
            data-testid="galat-bersihkan"
            className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
          >
            {galat}
          </div>
        )}

        {peringatanCloud && (
          <div
            role="alert"
            data-testid="peringatan-simpan-cloud-gagal"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px] text-awas"
          >
            <span>{peringatanCloud}</span>
            {simpanCloudTertunda && (
              <button
                type="button"
                disabled={sedangProses}
                data-testid="tombol-ulangi-simpan-cloud"
                onClick={() => void ulangiSimpanMetadataCloud()}
                className="rounded-tombol border border-awas bg-naik px-3 py-1.5 text-[12px] font-medium text-teks"
              >
                Coba kirim metadata lagi
              </button>
            )}
          </div>
        )}

        {infoPesan && (
          <div
            role="status"
            data-testid="info-bersihkan"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-teks"
          >
            {infoPesan}
          </div>
        )}

        {memuatAwal || memuatAuth ? (
          <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
            Memuat data versi proyek...
          </div>
        ) : !versiSumber ? (
          <div
            data-testid="keadaan-kosong-bersihkan"
            className="rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Belum ada resep pembersihan
            </h2>
            <p className="m-0 mb-4 max-w-[64ch] text-[14px] text-redup">
              Unggah data di halaman Data terlebih dahulu untuk melihat saran
              pembersihan yang sesuai. Data asli tidak pernah diubah.
            </p>
            <Link
              href={`/proyek/${proyekId}/data`}
              className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
            >
              Buka halaman Data
            </Link>
          </div>
        ) : (
          <>
            {/* Pilih versi sumber */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-panel px-[18px] py-3.5 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-redup">
                  <span>Versi data awal</span>
                  <select
                    value={versiSumber.id}
                    disabled={sedangProses}
                    data-testid="pilih-versi-sumber"
                    onChange={(e) => ubahVersiSumber(e.target.value)}
                    className="rounded-tombol border border-garis bg-naik px-2.5 py-1.5 text-[13px] text-teks"
                  >
                    {daftarVersiData.map((v) => (
                      <option key={v.id} value={v.id}>
                        Versi {v.nomor}: {v.namaFile} ({v.profil.baris} baris)
                      </option>
                    ))}
                  </select>
                </label>
                <span className="text-[12px] text-redup">
                  SHA-256: <code className="text-teks">{versiSumber.sha256.slice(0, 12)}</code>
                </span>
              </div>

              <button
                type="button"
                disabled={sedangProses}
                data-testid="tombol-muat-ulang-saran"
                onClick={() => void muatSaranUntukVersi(versiSumber)}
                className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[12px] font-medium text-teks hover:border-[#4a5047]"
              >
                Muat ulang saran
              </button>
            </div>

            {/* Konfirmasi sebelum menyimpan jika ada nilai gagal diubah */}
            {konfirmasiGagal && (
              <div
                role="alertdialog"
                aria-label="Konfirmasi nilai gagal diubah"
                data-testid="konfirmasi-nilai-gagal"
                className="rounded-panel border border-awas bg-panel p-[18px] text-[13px]"
              >
                <h2 className="m-0 mb-2 text-[15px] font-semibold text-awas">
                  Ada {konfirmasiGagal.totalGagal} nilai yang gagal diubah
                </h2>
                <p className="mt-0 mb-2 text-teks">
                  Nilai yang gagal diubah akan menjadi{" "}
                  <strong>kosong</strong> pada versi data baru. Periksa tanda
                  desimal atau urutan hari/bulan jika hasil ini tidak kamu
                  inginkan.
                </p>
                <ul className="mt-0 mb-3 list-disc pl-5 text-redup">
                  {konfirmasiGagal.rincian.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={sedangProses}
                    data-testid="tombol-konfirmasi-simpan-gagal"
                    onClick={() => void simpanVersiHasil(true)}
                    className="rounded-tombol border border-lime bg-lime px-3.5 py-2 text-[13px] font-medium text-tinta"
                  >
                    Ya, simpan dan biarkan jadi kosong
                  </button>
                  <button
                    type="button"
                    onClick={() => setKonfirmasiGagal(null)}
                    className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            {/* Panel utama: Saran di kiri, Resep aktif di kanan */}
            <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              {/* Saran pembersihan */}
              <div
                data-testid="panel-saran-resep"
                className="min-w-0 rounded-panel bg-panel p-[18px]"
              >
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-[15px] font-semibold text-teks">
                    Saran untuk data ini ({daftarSaran.length})
                  </h2>
                  <span className="text-[12px] text-redup">
                    Hanya saran. Tidak ada yang berjalan otomatis.
                  </span>
                </div>

                {daftarSaran.length === 0 ? (
                  <p
                    data-testid="saran-kosong"
                    className="m-0 text-[13px] text-redup"
                  >
                    {saranSudahDimuatUntukId === versiSumber.id
                      ? "Tidak ada saran pembersihan otomatis untuk versi data ini."
                      : "Menunggu hasil saran dari mesin..."}
                  </p>
                ) : (
                  <div className="grid gap-2.5">
                    {daftarSaran.map((saran, idx) => {
                      const sudahDisetujui = resepUi.some(
                        (x) => x.urutanSaran === idx,
                      );
                      const pribadiSaran = langkahKenaKolomPribadi(
                        saran.langkah,
                        semuaKolom,
                        kolomPribadiKontrak,
                      );

                      return (
                        <div
                          key={`${saran.langkah.jenis}-${formatKolomTarget(saran.langkah.kolom)}-${idx}`}
                          data-testid={`saran-item-${idx}`}
                          data-jenis={saran.langkah.jenis}
                          data-kolom={formatKolomTarget(saran.langkah.kolom)}
                          className="rounded-isi border border-garis bg-naik p-3.5 text-[13px]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium text-teks">
                                {labelLangkahResep(saran.langkah, {
                                  samarkanPribadi: true,
                                  semuaKolom,
                                  kolomPribadiKontrak,
                                })}
                              </div>
                              <p className="mt-1 mb-0 text-[12px] text-redup">
                                {saran.alasan}{" "}
                                <strong className="text-teks">
                                  ({saran.jumlah.toLocaleString("id-ID")} terdampak)
                                </strong>
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={sedangProses || sudahDisetujui}
                              data-testid={`tombol-setujui-saran-${idx}`}
                              onClick={() => setujuiSaran(idx)}
                              className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[12px] font-medium text-tinta disabled:border-garis disabled:bg-bidang disabled:text-redup"
                            >
                              {sudahDisetujui ? "Sudah di resep" : "Setujui"}
                            </button>
                          </div>

                          {/* Pengaturan tanda desimal / format tanggal langsung di saran */}
                          {saran.langkah.jenis === "ubah_tipe" &&
                            (saran.langkah.ke === "desimal" ||
                              saran.langkah.ke === "bilangan_bulat") && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-redup">
                                <label className="flex items-center gap-1.5">
                                  <span>Tanda desimal</span>
                                  <select
                                    value={saran.langkah.desimal ?? "."}
                                    disabled={sudahDisetujui}
                                    data-testid={`saran-desimal-${idx}`}
                                    onChange={(e) =>
                                      ubahSaranDiIndeks(idx, (l) =>
                                        l.jenis === "ubah_tipe"
                                          ? {
                                              ...l,
                                              desimal: e.target.value as
                                                | "."
                                                | ",",
                                            }
                                          : l,
                                      )
                                    }
                                    className="rounded-tombol border border-garis bg-bidang px-2 py-1 text-[12px] text-teks"
                                  >
                                    <option value=",">Koma (,)</option>
                                    <option value=".">Titik (.)</option>
                                  </select>
                                </label>
                              </div>
                            )}

                          {saran.langkah.jenis === "ubah_tipe" &&
                            saran.langkah.ke === "tanggal" && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-redup">
                                <label className="flex items-center gap-1.5">
                                  <span>Urutan tanggal</span>
                                  <select
                                    value={saran.langkah.format ?? "hari_dulu"}
                                    disabled={sudahDisetujui}
                                    data-testid={`saran-format-tanggal-${idx}`}
                                    onChange={(e) =>
                                      ubahSaranDiIndeks(idx, (l) =>
                                        l.jenis === "ubah_tipe"
                                          ? {
                                              ...l,
                                              format: e.target
                                                .value as FormatTanggalResep,
                                            }
                                          : l,
                                      )
                                    }
                                    className="rounded-tombol border border-garis bg-bidang px-2 py-1 text-[12px] text-teks"
                                  >
                                    <option value="hari_dulu">
                                      Hari dulu (DD/MM/YYYY)
                                    </option>
                                    <option value="bulan_dulu">
                                      Bulan dulu (MM/DD/YYYY)
                                    </option>
                                    <option value="iso">
                                      Tahun dulu (YYYY-MM-DD)
                                    </option>
                                  </select>
                                </label>
                              </div>
                            )}

                          {/* Daftar pasangan dari -> menjadi untuk saran seragamkan */}
                          {saran.langkah.jenis === "seragamkan" && (
                            <div className="mt-2.5 grid gap-1.5 border-t border-garis pt-2.5 text-[12px]">
                              {pribadiSaran && (
                                <p
                                  data-testid={`saran-pribadi-info-${idx}`}
                                  className="m-0 text-awas"
                                >
                                  Kolom ini ditandai sebagai data pribadi, jadi
                                  nilainya disamarkan di tampilan dan tidak
                                  dikirim ke server.
                                </p>
                              )}
                              {Object.entries(saran.langkah.peta ?? {}).map(
                                ([dari, menjadi]) => (
                                  <div
                                    key={dari}
                                    data-testid={`saran-pasangan-${idx}-${dari}`}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <span className="rounded bg-bidang px-2 py-0.5 text-teks">
                                      {pribadiSaran ? "*** (disamarkan)" : dari}
                                    </span>
                                    <span className="text-redup">menjadi</span>
                                    {pribadiSaran ? (
                                      <span className="rounded bg-bidang px-2 py-0.5 text-redup">
                                        *** (disamarkan)
                                      </span>
                                    ) : (
                                      <input
                                        type="text"
                                        aria-label={`Nilai pengganti untuk ${dari}`}
                                        value={menjadi}
                                        disabled={sudahDisetujui}
                                        onChange={(e) => {
                                          const nilaiBaru = e.target.value;
                                          ubahSaranDiIndeks(idx, (l) => {
                                            if (l.jenis !== "seragamkan") {
                                              return l;
                                            }
                                            return {
                                              ...l,
                                              peta: {
                                                ...(l.peta ?? {}),
                                                [dari]: nilaiBaru,
                                              },
                                            };
                                          });
                                        }}
                                        className="min-w-[130px] rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[12px] text-teks"
                                      />
                                    )}
                                    {!sudahDisetujui && (
                                      <button
                                        type="button"
                                        data-testid={`saran-buang-pasangan-${idx}-${dari}`}
                                        onClick={() =>
                                          ubahSaranDiIndeks(idx, (l) => {
                                            if (l.jenis !== "seragamkan") {
                                              return l;
                                            }
                                            const petaBaru = {
                                              ...(l.peta ?? {}),
                                            };
                                            delete petaBaru[dari];
                                            return { ...l, peta: petaBaru };
                                          })
                                        }
                                        className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[11px] text-buruk"
                                      >
                                        Buang
                                      </button>
                                    )}
                                  </div>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Resep aktif */}
              <div
                data-testid="panel-resep-aktif"
                className="min-w-0 rounded-panel bg-panel p-[18px]"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="m-0 text-[15px] font-semibold text-teks">
                    Resep ({resepUi.length} langkah)
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={sedangProses || tumpukanUrungkan.length === 0}
                      data-testid="tombol-urungkan"
                      onClick={urungkanLangkah}
                      className="rounded-tombol border border-garis bg-naik px-2.5 py-1 text-[12px] font-medium text-teks disabled:opacity-45"
                    >
                      Urungkan
                    </button>
                    <button
                      type="button"
                      disabled={sedangProses || tumpukanUlangi.length === 0}
                      data-testid="tombol-ulangi"
                      onClick={ulangiLangkah}
                      className="rounded-tombol border border-garis bg-naik px-2.5 py-1 text-[12px] font-medium text-teks disabled:opacity-45"
                    >
                      Ulangi
                    </button>
                  </div>
                </div>

                {kolomSeragamkanTanpaSpasi.length > 0 && (
                  <div
                    role="alert"
                    data-testid="peringatan-seragamkan-tanpa-spasi"
                    className="mb-3 rounded-isi border border-awas bg-naik px-3 py-2.5 text-[12px] text-awas"
                  >
                    Saran seragamkan dihitung setelah spasi dirapikan. Langkah
                    seragamkan untuk{" "}
                    <strong>{kolomSeragamkanTanpaSpasi.join(", ")}</strong>{" "}
                    belum didahului rapikan spasi, sehingga sebagian nilai
                    mungkin tidak cocok.
                  </div>
                )}

                {adaLangkahPribadiDisamarkan && (
                  <div
                    data-testid="info-privasi-resep"
                    className="mb-3 rounded-isi border border-garis bg-naik px-3 py-2.5 text-[12px] text-awas"
                  >
                    Resep menyentuh kolom data pribadi. Isi peta penggantian dan
                    nilai pengisi diganti penanda saat dikirim ke server, jadi
                    resep lengkap hanya tersimpan di browser ini.
                  </div>
                )}

                {resepUi.length === 0 ? (
                  <p className="m-0 text-[13px] text-redup">
                    Belum ada langkah di resep. Setujui saran di sebelah kiri
                    atau tambahkan langkah manual di bawah.
                  </p>
                ) : (
                  <div className="grid gap-2">
                    {resepUi.map((item, idx) => {
                      const pribadiItem = langkahKenaKolomPribadi(
                        item.langkah,
                        semuaKolom,
                        kolomPribadiKontrak,
                      );
                      return (
                        <div
                          key={item.id}
                          data-testid={`resep-langkah-${idx}`}
                          data-jenis={item.langkah.jenis}
                          data-kolom={formatKolomTarget(item.langkah.kolom)}
                          className="rounded-isi border border-garis bg-naik p-3 text-[13px]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="font-medium text-teks">
                              {idx + 1}.{" "}
                              {labelLangkahResep(item.langkah, {
                                samarkanPribadi: true,
                                semuaKolom,
                                kolomPribadiKontrak,
                              })}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              <button
                                type="button"
                                disabled={sedangProses || idx === 0}
                                data-testid={`langkah-naik-${idx}`}
                                onClick={() => geserLangkah(idx, -1)}
                                className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[11px] text-teks disabled:opacity-40"
                              >
                                Naik
                              </button>
                              <button
                                type="button"
                                disabled={
                                  sedangProses || idx === resepUi.length - 1
                                }
                                data-testid={`langkah-turun-${idx}`}
                                onClick={() => geserLangkah(idx, 1)}
                                className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[11px] text-teks disabled:opacity-40"
                              >
                                Turun
                              </button>
                              <button
                                type="button"
                                disabled={sedangProses}
                                data-testid={`langkah-hapus-${idx}`}
                                onClick={() => hapusLangkahDiResep(item.id)}
                                className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[11px] text-buruk"
                              >
                                Hapus
                              </button>
                            </div>
                          </div>

                          {/* Edit inline desimal/format untuk ubah_tipe */}
                          {item.langkah.jenis === "ubah_tipe" &&
                            (item.langkah.ke === "desimal" ||
                              item.langkah.ke === "bilangan_bulat") && (
                              <div className="mt-2 flex items-center gap-2 text-[12px] text-redup">
                                <label className="flex items-center gap-1.5">
                                  <span>Desimal</span>
                                  <select
                                    value={item.langkah.desimal ?? "."}
                                    data-testid={`resep-desimal-${idx}`}
                                    onChange={(e) =>
                                      ubahLangkahDiResep(item.id, (l) =>
                                        l.jenis === "ubah_tipe"
                                          ? {
                                              ...l,
                                              desimal: e.target.value as
                                                | "."
                                                | ",",
                                            }
                                          : l,
                                      )
                                    }
                                    className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[12px] text-teks"
                                  >
                                    <option value=",">Koma (,)</option>
                                    <option value=".">Titik (.)</option>
                                  </select>
                                </label>
                              </div>
                            )}

                          {item.langkah.jenis === "ubah_tipe" &&
                            item.langkah.ke === "tanggal" && (
                              <div className="mt-2 flex items-center gap-2 text-[12px] text-redup">
                                <label className="flex items-center gap-1.5">
                                  <span>Urutan</span>
                                  <select
                                    value={item.langkah.format ?? "hari_dulu"}
                                    data-testid={`resep-format-tanggal-${idx}`}
                                    onChange={(e) =>
                                      ubahLangkahDiResep(item.id, (l) =>
                                        l.jenis === "ubah_tipe"
                                          ? {
                                              ...l,
                                              format: e.target
                                                .value as FormatTanggalResep,
                                            }
                                          : l,
                                      )
                                    }
                                    className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[12px] text-teks"
                                  >
                                    <option value="hari_dulu">
                                      Hari dulu (DD/MM/YYYY)
                                    </option>
                                    <option value="bulan_dulu">
                                      Bulan dulu (MM/DD/YYYY)
                                    </option>
                                    <option value="iso">
                                      Tahun dulu (YYYY-MM-DD)
                                    </option>
                                  </select>
                                </label>
                              </div>
                            )}

                          {/* Edit inline pasangan seragamkan */}
                          {item.langkah.jenis === "seragamkan" && (
                            <div className="mt-2 grid gap-1.5 border-t border-garis pt-2 text-[12px]">
                              {Object.entries(item.langkah.peta ?? {}).map(
                                ([dari, menjadi]) => (
                                  <div
                                    key={dari}
                                    data-testid={`resep-pasangan-${idx}-${dari}`}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <span className="rounded bg-bidang px-2 py-0.5 text-teks">
                                      {pribadiItem ? "*** (disamarkan)" : dari}
                                    </span>
                                    <span className="text-redup">menjadi</span>
                                    {pribadiItem ? (
                                      <span className="rounded bg-bidang px-2 py-0.5 text-redup">
                                        *** (disamarkan)
                                      </span>
                                    ) : (
                                      <input
                                        type="text"
                                        aria-label={`Ubah tujuan untuk ${dari}`}
                                        value={menjadi}
                                        data-testid={`resep-input-menjadi-${idx}-${dari}`}
                                        onChange={(e) => {
                                          const vBaru = e.target.value;
                                          ubahLangkahDiResep(item.id, (l) =>
                                            l.jenis === "seragamkan"
                                              ? {
                                                  ...l,
                                                  peta: {
                                                    ...(l.peta ?? {}),
                                                    [dari]: vBaru,
                                                  },
                                                }
                                              : l,
                                          );
                                        }}
                                        className="min-w-[120px] rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[12px] text-teks"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      data-testid={`resep-buang-pasangan-${idx}-${dari}`}
                                      onClick={() =>
                                        ubahLangkahDiResep(item.id, (l) => {
                                          if (l.jenis !== "seragamkan") {
                                            return l;
                                          }
                                          const petaBaru = {
                                            ...(l.peta ?? {}),
                                          };
                                          delete petaBaru[dari];
                                          return { ...l, peta: petaBaru };
                                        })
                                      }
                                      className="rounded-tombol border border-garis bg-bidang px-2 py-0.5 text-[11px] text-buruk"
                                    >
                                      Buang
                                    </button>
                                  </div>
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="mt-3 mb-0 text-[12px] text-redup">
                  Resep selalu dijalankan ulang dari Versi {versiSumber.nomor}.
                  Versi lama tidak berubah.
                </p>
              </div>
            </div>

            {/* Tambah langkah manual & opsi Biarkan ke model (D3) */}
            <div
              data-testid="panel-tambah-langkah"
              className="min-w-0 rounded-panel bg-panel p-[18px]"
            >
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="m-0 text-[15px] font-semibold text-teks">
                    Tambah langkah manual
                  </h2>
                  <p className="mt-1 mb-0 text-[12px] text-redup">
                    Untuk nilai kosong, kamu bisa hapus baris, isi nilai tetap,
                    atau biarkan ke model.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="tombol-biarkan-ke-model"
                  onClick={() => setInfoBiarkanKeModel((prev) => !prev)}
                  className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[12px] font-medium text-teks hover:border-[#4a5047]"
                >
                  Biarkan kosong ke model
                </button>
              </div>

              {infoBiarkanKeModel && (
                <div
                  role="status"
                  data-testid="info-biarkan-ke-model"
                  className="mb-3 rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[13px] text-teks"
                >
                  <strong>Biarkan ke model tidak menambah langkah ke resep.</strong>{" "}
                  Pengisian nilai kosong dengan median (untuk angka) dan modus
                  (untuk kategori) dilakukan otomatis saat melatih model di
                  dalam Pipeline, hanya dari data latih agar tidak terjadi
                  kebocoran data.
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-4">
                <label className="grid gap-1 text-[12px] text-redup">
                  <span>Jenis langkah</span>
                  <select
                    value={jenisManual}
                    data-testid="pilih-jenis-manual"
                    onChange={(e) =>
                      setJenisManual(e.target.value as JenisLangkahManual)
                    }
                    className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                  >
                    <option value="rapikan_spasi">Rapikan spasi</option>
                    <option value="ubah_tipe">Ubah tipe</option>
                    <option value="isi_kosong">Isi nilai kosong tetap</option>
                    <option value="hapus_baris_kosong">
                      Hapus baris kosong
                    </option>
                    <option value="hapus_duplikat">Hapus baris kembar</option>
                    <option value="seragamkan">Seragamkan kategori</option>
                  </select>
                </label>

                <label className="grid gap-1 text-[12px] text-redup">
                  <span>Kolom</span>
                  <select
                    value={kolomManual}
                    data-testid="pilih-kolom-manual"
                    onChange={(e) => setKolomManual(e.target.value)}
                    className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                  >
                    {(jenisManual === "rapikan_spasi" ||
                      jenisManual === "hapus_baris_kosong" ||
                      jenisManual === "hapus_duplikat") && (
                      <option value="__semua__">Semua kolom</option>
                    )}
                    {semuaKolom.map((c) => (
                      <option key={c} value={c}>
                        {c}
                        {adalahKolomPribadi(c, kolomPribadiKontrak)
                          ? " (data pribadi)"
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {jenisManual === "ubah_tipe" && (
                  <>
                    <label className="grid gap-1 text-[12px] text-redup">
                      <span>Ubah ke tipe</span>
                      <select
                        value={keManual}
                        data-testid="pilih-ke-manual"
                        onChange={(e) =>
                          setKeManual(e.target.value as TipeUbahResep)
                        }
                        className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                      >
                        <option value="desimal">Desimal</option>
                        <option value="bilangan_bulat">Bilangan bulat</option>
                        <option value="tanggal">Tanggal</option>
                        <option value="boolean">Boolean</option>
                      </select>
                    </label>

                    {(keManual === "desimal" ||
                      keManual === "bilangan_bulat") && (
                      <label className="grid gap-1 text-[12px] text-redup">
                        <span>Tanda desimal</span>
                        <select
                          value={desimalManual}
                          data-testid="pilih-desimal-manual"
                          onChange={(e) =>
                            setDesimalManual(e.target.value as "." | ",")
                          }
                          className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                        >
                          <option value=".">Titik (.)</option>
                          <option value=",">Koma (,)</option>
                        </select>
                      </label>
                    )}

                    {keManual === "tanggal" && (
                      <label className="grid gap-1 text-[12px] text-redup">
                        <span>Urutan hari/bulan</span>
                        <select
                          value={formatTanggalManual}
                          data-testid="pilih-format-tanggal-manual"
                          onChange={(e) =>
                            setFormatTanggalManual(
                              e.target.value as FormatTanggalResep,
                            )
                          }
                          className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                        >
                          <option value="hari_dulu">
                            Hari dulu (DD/MM/YYYY)
                          </option>
                          <option value="bulan_dulu">
                            Bulan dulu (MM/DD/YYYY)
                          </option>
                          <option value="iso">Tahun dulu (YYYY-MM-DD)</option>
                        </select>
                      </label>
                    )}
                  </>
                )}

                {jenisManual === "isi_kosong" && (
                  <>
                    <label className="grid gap-1 text-[12px] text-redup">
                      <span>Nilai pengganti</span>
                      <input
                        type="text"
                        value={nilaiIsiManual}
                        data-testid="input-nilai-isi-manual"
                        placeholder="Contoh: 0 atau tidak diketahui"
                        onChange={(e) => setNilaiIsiManual(e.target.value)}
                        className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                      />
                    </label>
                    <label className="grid gap-1 text-[12px] text-redup">
                      <span>Desimal angka (jika numerik)</span>
                      <select
                        value={desimalManual}
                        onChange={(e) =>
                          setDesimalManual(e.target.value as "." | ",")
                        }
                        className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                      >
                        <option value=".">Titik (.)</option>
                        <option value=",">Koma (,)</option>
                      </select>
                    </label>
                  </>
                )}

                {jenisManual === "seragamkan" && (
                  <>
                    <label className="grid gap-1 text-[12px] text-redup">
                      <span>Nilai asal (dari)</span>
                      <input
                        type="text"
                        value={dariManual}
                        data-testid="input-dari-manual"
                        placeholder="Contoh: Jatim"
                        onChange={(e) => setDariManual(e.target.value)}
                        className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                      />
                    </label>
                    <label className="grid gap-1 text-[12px] text-redup">
                      <span>Nilai tujuan (menjadi)</span>
                      <input
                        type="text"
                        value={menjadiManual}
                        data-testid="input-menjadi-manual"
                        placeholder="Contoh: Jawa Timur"
                        onChange={(e) => setMenjadiManual(e.target.value)}
                        className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                      />
                    </label>
                  </>
                )}
              </div>

              <div className="mt-3">
                <button
                  type="button"
                  disabled={sedangProses}
                  data-testid="tombol-tambah-langkah-manual"
                  onClick={tambahLangkahManual}
                  className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks hover:border-[#4a5047]"
                >
                  Tambahkan ke resep
                </button>
              </div>
            </div>

            {/* Hasil pratinjau resep */}
            {hasilPratinjau && ringkasan && (
              <div
                data-testid="panel-pratinjau-resep"
                className="min-w-0 rounded-panel bg-panel p-[18px]"
              >
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-[15px] font-semibold text-teks">
                    Pratinjau hasil resep
                  </h2>
                  <span className="text-[12px] text-redup">
                    Nomor baris mengacu ke Versi {versiSumber.nomor} sebelum
                    resep (judul kolom adalah baris 1).
                  </span>
                </div>

                {hasilPratinjau.sama_dengan_awal && (
                  <div
                    data-testid="info-sama-dengan-awal"
                    className="mb-3 rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[13px] text-awas"
                  >
                    Hasil resep sama persis dengan data awal. Menyimpan tidak
                    akan membuat versi data baru.
                  </div>
                )}

                <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded-isi bg-naik p-3">
                    <div
                      data-testid="pratinjau-baris-hasil"
                      className="text-[22px] font-semibold text-teks"
                    >
                      {hasilPratinjau.baris.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[12px] text-redup">
                      Baris hasil (dari{" "}
                      {versiSumber.profil.baris.toLocaleString("id-ID")})
                    </div>
                  </div>
                  <div className="rounded-isi bg-naik p-3">
                    <div
                      data-testid="pratinjau-sel-berubah"
                      className="text-[22px] font-semibold text-teks"
                    >
                      {ringkasan.totalSelBerubah.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[12px] text-redup">Sel berubah</div>
                  </div>
                  <div className="rounded-isi bg-naik p-3">
                    <div
                      data-testid="pratinjau-baris-dihapus"
                      className="text-[22px] font-semibold text-teks"
                    >
                      {ringkasan.totalBarisDihapus.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[12px] text-redup">Baris dihapus</div>
                  </div>
                  <div className="rounded-isi bg-naik p-3">
                    <div
                      data-testid="pratinjau-nilai-gagal"
                      className={`text-[22px] font-semibold ${
                        ringkasan.totalGagal > 0 ? "text-awas" : "text-baik"
                      }`}
                    >
                      {ringkasan.totalGagal.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[12px] text-redup">
                      Nilai gagal diubah (jadi kosong)
                    </div>
                  </div>
                </div>

                {/* Laporan per langkah */}
                <div className="mb-4 grid gap-2">
                  {hasilPratinjau.laporan.map((lap) => {
                    const lAktif = resepAktif[lap.langkah - 1];
                    return (
                      <div
                        key={lap.langkah}
                        data-testid={`laporan-langkah-${lap.langkah}`}
                        className="rounded-isi border border-garis bg-naik px-3.5 py-2.5 text-[13px]"
                      >
                        <div className="font-medium text-teks">
                          Langkah {lap.langkah}:{" "}
                          {lAktif
                            ? labelLangkahResep(lAktif, {
                                samarkanPribadi: true,
                                semuaKolom,
                                kolomPribadiKontrak,
                              })
                            : lap.jenis}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-redup">
                          <span>
                            Sel berubah:{" "}
                            <strong className="text-teks">
                              {lap.sel_berubah}
                            </strong>
                            {lap.contoh_berubah.length > 0 &&
                              ` (contoh baris: ${lap.contoh_berubah.join(", ")})`}
                          </span>
                          <span>
                            Baris dihapus:{" "}
                            <strong className="text-teks">
                              {lap.baris_dihapus}
                            </strong>
                            {lap.contoh_dihapus.length > 0 &&
                              ` (maksimal 50 contoh baris: ${lap.contoh_dihapus.join(", ")})`}
                          </span>
                          <span
                            className={lap.gagal > 0 ? "text-awas" : undefined}
                          >
                            Nilai gagal diubah:{" "}
                            <strong>{lap.gagal}</strong>
                            {lap.contoh_gagal.length > 0 &&
                              ` (contoh baris: ${lap.contoh_gagal.join(", ")})`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pratinjau tabel hasil */}
                {kolomPribadiKontrak.size > 0 && (
                  <p
                    data-testid="info-samaran-pratinjau-bersihkan"
                    className="mt-0 mb-2 text-[12px] text-awas"
                  >
                    Kolom data pribadi dari kontrak (
                    {Array.from(kolomPribadiKontrak).join(", ")}) disamarkan di
                    pratinjau ini. Penyamaran hanya di tampilan.
                  </p>
                )}

                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Tabel pratinjau hasil resep"
                  data-testid="tabel-pratinjau-resep"
                  className="max-w-full overflow-x-auto rounded-isi border border-garis bg-bidang"
                >
                  <table className="w-full border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-garis text-left text-redup">
                        {hasilPratinjau.pratinjau.kolom.map((k) => (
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
                      {hasilPratinjau.pratinjau.baris.map((row, rIdx) => (
                        <tr
                          key={`prev-${rIdx}`}
                          className="border-b border-garis last:border-0"
                        >
                          {row.map((sel, cIdx) => {
                            const namaKolom =
                              hasilPratinjau.pratinjau.kolom[cIdx];
                            const disamarkan =
                              namaKolom && kolomPribadiKontrak.has(namaKolom);
                            return (
                              <td
                                key={`prev-${rIdx}-${cIdx}`}
                                className="px-2.5 py-2 whitespace-nowrap text-teks"
                              >
                                {sel === null ? (
                                  <span className="text-awas">kosong</span>
                                ) : disamarkan ? (
                                  <span className="text-redup">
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
            )}
          </>
        )}

        {/* Riwayat resep tersimpan dari cloud yang berisi penanda (hanya baca, tidak bisa dijalankan) */}
        {!memuatAwal && !memuatAuth && riwayatCloudBertanda.length > 0 && (
          <div
            data-testid="panel-riwayat-resep-cloud"
            className="min-w-0 rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Riwayat resep dari server (hanya baca)
            </h2>
            <p className="mt-0 mb-3 text-[12px] text-redup">
              Resep dari server yang berisi penanda data pribadi tidak bisa
              dijalankan ulang. Resep lengkap hanya tersedia di browser tempat
              resep dibuat.
            </p>
            <div className="grid gap-2">
              {riwayatCloudBertanda.map((ds) => (
                <div
                  key={ds.id}
                  data-testid={`riwayat-resep-cloud-${ds.versi}`}
                  className="rounded-isi border border-garis bg-naik p-3 text-[13px]"
                >
                  <div className="font-medium text-teks">
                    Versi {ds.versi}: {ds.nama} ({ds.resep.length} langkah)
                  </div>
                  <ul className="mt-1.5 mb-0 list-disc pl-5 text-[12px] text-redup">
                    {ds.resep.map((l, i) => (
                      <li key={i}>
                        {labelLangkahResep(l, {
                          samarkanPribadi: true,
                          semuaKolom,
                          kolomPribadiKontrak,
                        })}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
