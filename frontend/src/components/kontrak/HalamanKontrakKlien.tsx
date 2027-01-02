"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { stringify as keYaml } from "yaml";
import { useAuth } from "@/components/auth/KonteksAuth";
import { EditorKontrak } from "@/components/kontrak/EditorKontrak";
import { PitaKolom } from "@/components/kontrak/PitaKolom";
import { adalahUuid } from "@/lib/auth/tujuan";
import {
  bandingkanSemver,
  sanitasiKontrakUntukSimpan,
  sanitasiTemuanUntukSimpan,
  validasiStrukturKontrak,
} from "@/lib/kontrak/validasi";
import { KlienMesin } from "@/lib/mesin/klien";
import { BATAS_UKURAN_FILE_BYTE } from "@/lib/mesin/konstanta";
import {
  GalatMesin,
  type HasilBandingkanKontrak,
  type KontrakData,
  type ProgresWorker,
} from "@/lib/mesin/tipe";
import {
  aktifkanKontrakLokal,
  daftarKontrakLokal,
  daftarPemeriksaanLokal,
  daftarVersi,
  hitungStatusKontrakVersi,
  simpanDrafKontrakLokal,
  simpanPemeriksaanLokal,
  type KontrakRekaman,
  type PemeriksaanRekaman,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  aktifkanKontrakCloud,
  ambilDaftarKontrakCloud,
  ambilRiwayatPemeriksaanCloud,
  buatDrafKontrakCloud,
  cloudKeKontrakRekaman,
  cloudKePemeriksaanRekaman,
  simpanPemeriksaanCloud,
  ubahDrafKontrakCloud,
} from "@/lib/supabase/kontrak";
import {
  ambilDatasetProyekCloud,
  ambilProyekById,
  type ProyekCloud,
} from "@/lib/supabase/proyek";

interface PropsHalamanKontrakKlien {
  proyekId: string;
}

type FilterStatus = "semua" | "lolos" | "peringatan" | "ditolak";

function formatWaktu(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) {
    return iso;
  }
  return t.toLocaleString("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function bersihkanNamaUnduh(nama: string): string {
  return (
    nama
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "kontrak-data"
  );
}

export function HalamanKontrakKlien({ proyekId }: PropsHalamanKontrakKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const inputFileBaruRef = useRef<HTMLInputElement>(null);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] = useState(false);

  const [versiData, setVersiData] = useState<VersiDataset[]>([]);
  const [daftarKontrak, setDaftarKontrak] = useState<KontrakRekaman[]>([]);
  const [riwayat, setRiwayat] = useState<PemeriksaanRekaman[]>([]);
  const [kontrakDipilihId, setKontrakDipilihId] = useState<string | null>(null);

  // State draf yang sedang diedit (bisa draf tersimpan atau draf baru hasil "Buat versi baru").
  const [drafEdit, setDrafEdit] = useState<KontrakData | null>(null);
  const [drafCatatan, setDrafCatatan] = useState<string>("");
  const [drafIdAktif, setDrafIdAktif] = useState<string | null>(null);
  const [kontrakInduk, setKontrakInduk] = useState<KontrakRekaman | null>(null);
  const [perbandingan, setPerbandingan] =
    useState<HasilBandingkanKontrak | null>(null);
  const [galatKolom, setGalatKolom] = useState<Record<string, string[]>>({});
  const [galatPolaPython, setGalatPolaPython] = useState<
    Record<string, string>
  >({});
  const [konfirmasiAktifkan, setKonfirmasiAktifkan] = useState(false);

  // State pemeriksaan & riwayat
  const [desimalFileBaru, setDesimalFileBaru] = useState<"." | ",">(".");
  const [kolomDiabaikan, setKolomDiabaikan] = useState<string[]>([]);
  const [hasilPeriksaTampil, setHasilPeriksaTampil] =
    useState<PemeriksaanRekaman | null>(null);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("semua");

  // Status proses & pesan
  const [memuatAwal, setMemuatAwal] = useState(true);
  const [sedangProses, setSedangProses] = useState(false);
  const [sedangMemeriksa, setSedangMemeriksa] = useState(false);
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [galat, setGalat] = useState("");
  const [peringatanRiwayat, setPeringatanRiwayat] = useState("");
  const [infoPesan, setInfoPesan] = useState("");

  const versiDataTerbaru =
    versiData.length > 0 ? versiData[versiData.length - 1] : null;
  const kontrakAktif =
    daftarKontrak.find((k) => k.status === "aktif") ?? null;
  const kontrakDipilih =
    daftarKontrak.find((k) => k.id === kontrakDipilihId) ??
    kontrakAktif ??
    daftarKontrak[0] ??
    null;

  const statusVersiData = hitungStatusKontrakVersi(
    versiDataTerbaru,
    kontrakAktif,
    riwayat,
  );

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      klienRef.current?.batal();
      Promise.resolve().then(() => {
        setVersiData([]);
        setDaftarKontrak([]);
        setRiwayat([]);
        setKontrakDipilihId(null);
        setDrafEdit(null);
        setDrafIdAktif(null);
        setKontrakInduk(null);
        setPerbandingan(null);
        setHasilPeriksaTampil(null);
        setKonfirmasiAktifkan(false);
      });
    }
  }, [pemilikId]);

  function ambilKlien(): KlienMesin {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }

  const pastikanMesinSiap = useCallback(async (): Promise<KlienMesin> => {
    const klien = ambilKlien();
    if (klien.siap) {
      return klien;
    }
    setProgres({
      tahap: "muat",
      pesan: "Menyiapkan mesin Python di browser...",
    });
    await klien.muat((p) => setProgres(p));
    setProgres(null);
    return klien;
  }, []);

  const muatSemuaData = useCallback(async () => {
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
      setVersiData(lokalVersi);

      let kontrakList: KontrakRekaman[] = [];
      let riwayatList: PemeriksaanRekaman[] = [];

      if (proyekAktifCloud && klienSupabase) {
        const [kontrakCloud, periksaCloud, datasetCloud] = await Promise.all([
          ambilDaftarKontrakCloud(klienSupabase, proyekAktifCloud.id),
          ambilRiwayatPemeriksaanCloud(klienSupabase, proyekAktifCloud.id),
          ambilDatasetProyekCloud(klienSupabase, proyekAktifCloud.id),
        ]);

        kontrakList = kontrakCloud.map((row) =>
          cloudKeKontrakRekaman(pemilikId, row),
        );
        const petaKontrak = new Map(kontrakList.map((k) => [k.id, k]));
        const petaDs = new Map(
          datasetCloud.map((d) => [
            d.id,
            { nama: d.nama, sha256: d.sidik_sha256, baris: d.baris },
          ]),
        );
        riwayatList = periksaCloud.map((row) =>
          cloudKePemeriksaanRekaman(pemilikId, row, petaKontrak, petaDs),
        );
      } else {
        [kontrakList, riwayatList] = await Promise.all([
          daftarKontrakLokal(pemilikId, proyekId),
          daftarPemeriksaanLokal(pemilikId, proyekId),
        ]);
      }

      setDaftarKontrak(kontrakList);
      setRiwayat(riwayatList);

      const aktif =
        kontrakList.find((k) => k.status === "aktif") ?? kontrakList[0] ?? null;
      if (aktif) {
        setKontrakDipilihId(aktif.id);
        if (aktif.status === "draf") {
          setDrafEdit(aktif.isi);
          setDrafCatatan(aktif.catatan);
          setDrafIdAktif(aktif.id);
          const induk = aktif.kontrakIndukId
            ? (kontrakList.find((k) => k.id === aktif.kontrakIndukId) ?? null)
            : null;
          setKontrakInduk(induk);
        } else {
          setDrafEdit(null);
          setDrafIdAktif(null);
          setKontrakInduk(null);
        }
      } else {
        setKontrakDipilihId(null);
        setDrafEdit(null);
        setDrafIdAktif(null);
        setKontrakInduk(null);
      }

      if (riwayatList.length > 0) {
        setHasilPeriksaTampil(riwayatList[0]);
      }
    } catch (err) {
      setGalat(
        err instanceof Error
          ? err.message
          : "Gagal memuat kontrak dan riwayat pemeriksaan.",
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
        await muatSemuaData();
      }
    });
    return () => {
      aktif = false;
    };
  }, [memuatAuth, muatSemuaData]);

  function pilihKontrakDariDaftar(rekaman: KontrakRekaman): void {
    setKontrakDipilihId(rekaman.id);
    setKonfirmasiAktifkan(false);
    setGalat("");
    setGalatKolom({});
    setGalatPolaPython({});
    setPerbandingan(null);

    if (rekaman.status === "draf") {
      setDrafEdit(rekaman.isi);
      setDrafCatatan(rekaman.catatan);
      setDrafIdAktif(rekaman.id);
      const induk = rekaman.kontrakIndukId
        ? (daftarKontrak.find((k) => k.id === rekaman.kontrakIndukId) ?? null)
        : (daftarKontrak.find(
            (k) =>
              k.id !== rekaman.id &&
              k.nama === rekaman.nama &&
              k.status === "aktif",
          ) ?? null);
      setKontrakInduk(induk);
    } else {
      setDrafEdit(null);
      setDrafCatatan(rekaman.catatan);
      setDrafIdAktif(null);
      setKontrakInduk(null);
    }
  }

  async function usulkanKontrakDariData(): Promise<void> {
    if (!versiDataTerbaru) {
      setGalat("Tambahkan data di halaman Data terlebih dahulu.");
      return;
    }

    setGalat("");
    setInfoPesan("");
    setSedangProses(true);
    setKonfirmasiAktifkan(false);

    try {
      const klien = await pastikanMesinSiap();
      await klien.baca(versiDataTerbaru.bytes, versiDataTerbaru.desimal);
      const namaDefault = versiDataTerbaru.namaFile.replace(/\.csv$/i, "");
      const usulan = await klien.usulkanKontrak(namaDefault || "Kontrak data");
      const bersih = sanitasiKontrakUntukSimpan({ ...usulan, status: "draf" });

      let tersimpan: KontrakRekaman;
      const klienSupabase = ambilKlienSupabase();
      if (proyekCloud && klienSupabase) {
        const row = await buatDrafKontrakCloud(klienSupabase, {
          proyekId: proyekCloud.id,
          nama: bersih.nama,
          versi: bersih.versi,
          isi: bersih,
          catatan: "Usulan awal dari data contoh.",
        });
        tersimpan = cloudKeKontrakRekaman(pemilikId, row);
      } else {
        tersimpan = await simpanDrafKontrakLokal({
          pemilikId,
          proyekId,
          nama: bersih.nama,
          versi: bersih.versi,
          isi: bersih,
          catatan: "Usulan awal dari data contoh.",
        });
      }

      setDaftarKontrak((prev) => [tersimpan, ...prev]);
      setKontrakDipilihId(tersimpan.id);
      setDrafEdit(tersimpan.isi);
      setDrafCatatan(tersimpan.catatan);
      setDrafIdAktif(tersimpan.id);
      setKontrakInduk(null);
      setPerbandingan(null);
      setGalatKolom({});
      setGalatPolaPython({});
      setInfoPesan(
        `Draf kontrak ${tersimpan.nama} versi ${tersimpan.versi} berhasil diusulkan. Tinjau aturan sebelum mengaktifkannya.`,
      );
    } catch (err) {
      setGalat(
        err instanceof Error ? err.message : "Gagal mengusulkan kontrak data.",
      );
    } finally {
      setSedangProses(false);
      setProgres(null);
    }
  }

  function mulaiBuatVersiBaru(induk: KontrakRekaman): void {
    setGalat("");
    setInfoPesan("");
    setKonfirmasiAktifkan(false);
    setGalatKolom({});
    setGalatPolaPython({});

    const salinan: KontrakData = JSON.parse(
      JSON.stringify({ ...induk.isi, status: "draf" }),
    ) as KontrakData;

    setKontrakInduk(induk);
    setDrafIdAktif(null);
    setDrafEdit(salinan);
    setDrafCatatan("");
    setPerbandingan({
      merusak: [],
      aman: [],
      versi_usulan: induk.versi,
    });
    setInfoPesan(
      `Menyalin versi ${induk.versi} menjadi draf baru. Ubah minimal satu aturan agar nomor versi otomatis dihitung oleh mesin.`,
    );
  }

  async function periksaPolaDiPython(
    namaKolom: string,
    pola: string,
  ): Promise<boolean> {
    if (!pola.trim()) {
      setGalatPolaPython((prev) => {
        const salinan = { ...prev };
        delete salinan[namaKolom];
        return salinan;
      });
      return true;
    }

    try {
      const klien = await pastikanMesinSiap();
      const hasil = await klien.validasiPola(pola);
      if (!hasil.sah) {
        setGalatPolaPython((prev) => ({
          ...prev,
          [namaKolom]: hasil.pesan ?? "Pola Python tidak sah.",
        }));
        return false;
      }
      setGalatPolaPython((prev) => {
        const salinan = { ...prev };
        delete salinan[namaKolom];
        return salinan;
      });
      return true;
    } catch {
      setGalatPolaPython((prev) => ({
        ...prev,
        [namaKolom]: "Gagal memeriksa pola di mesin Python.",
      }));
      return false;
    }
  }

  async function hitungBandingkanSekarang(
    induk: KontrakRekaman,
    calon: KontrakData,
  ): Promise<HasilBandingkanKontrak> {
    const klien = await pastikanMesinSiap();
    const bersih = sanitasiKontrakUntukSimpan({ ...calon, status: "draf" });
    const hasil = await klien.bandingkanKontrak(induk.isi, bersih);
    setPerbandingan(hasil);
    return hasil;
  }

  async function validasiPenuhDraf(calon: KontrakData): Promise<{
    sah: boolean;
    bersih: KontrakData;
    hasilBanding: HasilBandingkanKontrak | null;
  }> {
    const bersih = sanitasiKontrakUntukSimpan({ ...calon, status: "draf" });
    const { galatUmum, galatKolom: gKolom } = validasiStrukturKontrak(bersih);
    setGalatKolom(gKolom);

    // Validasi setiap pola regex di Python (bukan RegExp JavaScript).
    const galatPolaBaru: Record<string, string> = {};
    const kolomBerpola = bersih.kolom.filter((k) => Boolean(k.pola));
    if (kolomBerpola.length > 0) {
      const klien = await pastikanMesinSiap();
      for (const k of kolomBerpola) {
        if (k.pola) {
          const res = await klien.validasiPola(k.pola);
          if (!res.sah) {
            galatPolaBaru[k.nama] = res.pesan ?? "Pola Python tidak sah.";
          }
        }
      }
    }
    setGalatPolaPython(galatPolaBaru);

    if (
      galatUmum.length > 0 ||
      Object.keys(gKolom).length > 0 ||
      Object.keys(galatPolaBaru).length > 0
    ) {
      setGalat(
        galatUmum[0] ??
          "Masih ada aturan kolom yang belum sah. Periksa pesan galat di tiap kolom.",
      );
      return { sah: false, bersih, hasilBanding: null };
    }

    // Jika diturunkan dari versi sebelumnya: wajib ada perubahan dan versi >= versi_usulan.
    let hasilBanding: HasilBandingkanKontrak | null = null;
    if (kontrakInduk) {
      hasilBanding = await hitungBandingkanSekarang(kontrakInduk, bersih);
      if (
        hasilBanding.merusak.length === 0 &&
        hasilBanding.aman.length === 0
      ) {
        setGalat(
          "Belum ada perubahan aturan dibanding versi sebelumnya. Ubah minimal satu aturan sebelum menyimpan atau mengaktifkan.",
        );
        return { sah: false, bersih, hasilBanding };
      }

      if (bandingkanSemver(bersih.versi, hasilBanding.versi_usulan) < 0) {
        setGalat(
          `Nomor versi ${bersih.versi} terlalu rendah. Perubahan ini mewajibkan minimal versi ${hasilBanding.versi_usulan}.`,
        );
        return { sah: false, bersih, hasilBanding };
      }
    }

    // Tolak nomor versi yang sudah dipakai untuk nama kontrak yang sama.
    const duplikatVersi = daftarKontrak.find(
      (k) =>
        k.id !== drafIdAktif &&
        k.nama === bersih.nama &&
        k.versi === bersih.versi,
    );
    if (duplikatVersi) {
      setGalat(
        `Nomor versi ${bersih.versi} sudah ada untuk kontrak ${bersih.nama}. Gunakan nomor versi lain.`,
      );
      return { sah: false, bersih, hasilBanding };
    }

    return { sah: true, bersih, hasilBanding };
  }

  async function simpanDraf(): Promise<KontrakRekaman | null> {
    if (!drafEdit) {
      return null;
    }

    setGalat("");
    setInfoPesan("");
    setSedangProses(true);

    try {
      const cek = await validasiPenuhDraf(drafEdit);
      if (!cek.sah) {
        return null;
      }

      let tersimpan: KontrakRekaman;
      const klienSupabase = ambilKlienSupabase();

      if (proyekCloud && klienSupabase) {
        if (drafIdAktif) {
          const row = await ubahDrafKontrakCloud(klienSupabase, drafIdAktif, {
            nama: cek.bersih.nama,
            versi: cek.bersih.versi,
            isi: cek.bersih,
            catatan: drafCatatan,
          });
          tersimpan = cloudKeKontrakRekaman(pemilikId, row);
        } else {
          const row = await buatDrafKontrakCloud(klienSupabase, {
            proyekId: proyekCloud.id,
            nama: cek.bersih.nama,
            versi: cek.bersih.versi,
            isi: cek.bersih,
            catatan: drafCatatan,
          });
          tersimpan = cloudKeKontrakRekaman(pemilikId, row);
        }
      } else {
        tersimpan = await simpanDrafKontrakLokal({
          id: drafIdAktif ?? undefined,
          pemilikId,
          proyekId,
          nama: cek.bersih.nama,
          versi: cek.bersih.versi,
          isi: cek.bersih,
          catatan: drafCatatan,
          kontrakIndukId: kontrakInduk?.id,
        });
      }

      setDaftarKontrak((prev) => {
        const tanpa = prev.filter((k) => k.id !== tersimpan.id);
        return [tersimpan, ...tanpa];
      });
      setKontrakDipilihId(tersimpan.id);
      setDrafIdAktif(tersimpan.id);
      setDrafEdit(tersimpan.isi);
      setInfoPesan(
        `Draf kontrak ${tersimpan.nama} versi ${tersimpan.versi} tersimpan.`,
      );
      return tersimpan;
    } catch (err) {
      setGalat(
        err instanceof Error ? err.message : "Gagal menyimpan draf kontrak.",
      );
      return null;
    } finally {
      setSedangProses(false);
      setProgres(null);
    }
  }

  async function bukaKonfirmasiAktifkan(): Promise<void> {
    if (!drafEdit) {
      return;
    }
    setGalat("");
    setSedangProses(true);
    try {
      const cek = await validasiPenuhDraf(drafEdit);
      if (cek.sah) {
        setKonfirmasiAktifkan(true);
      }
    } finally {
      setSedangProses(false);
      setProgres(null);
    }
  }

  async function aktifkanSekarang(): Promise<void> {
    if (!drafEdit) {
      return;
    }

    const tersimpan = await simpanDraf();
    if (!tersimpan) {
      setKonfirmasiAktifkan(false);
      return;
    }

    setSedangProses(true);
    setGalat("");

    try {
      const klienSupabase = ambilKlienSupabase();
      if (proyekCloud && klienSupabase) {
        await aktifkanKontrakCloud(klienSupabase, tersimpan.id);
      } else {
        await aktifkanKontrakLokal(pemilikId, proyekId, tersimpan.id);
      }

      setKonfirmasiAktifkan(false);
      setDrafEdit(null);
      setDrafIdAktif(null);
      setKontrakInduk(null);
      setPerbandingan(null);
      await muatSemuaData();
      setInfoPesan(
        `Kontrak ${tersimpan.nama} versi ${tersimpan.versi} sekarang aktif dan terkunci.`,
      );
    } catch (err) {
      setGalat(
        err instanceof Error ? err.message : "Gagal mengaktifkan kontrak.",
      );
    } finally {
      setSedangProses(false);
    }
  }

  async function jalankanPemeriksaan(opsi: {
    kontrak: KontrakRekaman;
    fileBaru?: File;
  }): Promise<void> {
    setGalat("");
    setInfoPesan("");
    setPeringatanRiwayat("");

    if (opsi.fileBaru && opsi.fileBaru.size > BATAS_UKURAN_FILE_BYTE) {
      setGalat(
        "Ukuran berkas melebihi batas 10 MB. Pilih berkas CSV yang lebih kecil.",
      );
      return;
    }

    if (!opsi.fileBaru && !versiDataTerbaru) {
      setGalat("Belum ada data proyek untuk diperiksa.");
      return;
    }

    setSedangProses(true);
    setSedangMemeriksa(true);

    try {
      const klien = await pastikanMesinSiap();

      let hasil;
      let datasetIdUntukRiwayat: string | null = null;
      let datasetShaUntukRiwayat: string | null = null;
      let namaBerkas: string | null = null;

      if (opsi.fileBaru) {
        const bytes = await opsi.fileBaru.arrayBuffer();
        hasil = await klien.periksaKontrak(
          opsi.kontrak.isi,
          bytes,
          desimalFileBaru,
          kolomDiabaikan,
        );
        // File baru TIDAK disimpan sebagai versi data dan dataset_id = null.
        datasetIdUntukRiwayat = null;
        datasetShaUntukRiwayat = null;
        namaBerkas = null;
      } else if (versiDataTerbaru) {
        await klien.baca(versiDataTerbaru.bytes, versiDataTerbaru.desimal);
        hasil = await klien.periksaKontrak(
          opsi.kontrak.isi,
          undefined,
          versiDataTerbaru.desimal,
          kolomDiabaikan,
        );
        datasetIdUntukRiwayat =
          proyekCloud && versiDataTerbaru.datasetCloudId
            ? versiDataTerbaru.datasetCloudId
            : versiDataTerbaru.id;
        datasetShaUntukRiwayat = versiDataTerbaru.sha256;
        namaBerkas = versiDataTerbaru.namaFile;
      } else {
        return;
      }

      const temuanAman = sanitasiTemuanUntukSimpan(hasil.temuan);
      const idRekaman = crypto.randomUUID();
      const waktuSekarang = new Date().toISOString();

      const rekamanTampil: PemeriksaanRekaman = {
        id: idRekaman,
        pemilikId,
        proyekId,
        kontrakId: opsi.kontrak.id,
        kontrakNama: opsi.kontrak.nama,
        kontrakVersi: opsi.kontrak.versi,
        datasetId: datasetIdUntukRiwayat,
        datasetSha256: datasetShaUntukRiwayat,
        namaBerkas,
        jumlahBaris: hasil.jumlah_baris,
        kolomDiabaikan: hasil.kolom_diabaikan ?? [...kolomDiabaikan],
        sumber: "web",
        status: hasil.status,
        temuan: temuanAman,
        dibuat: waktuSekarang,
      };

      // Tampilkan hasil lebih dulu walau simpan riwayat gagal.
      setHasilPeriksaTampil(rekamanTampil);

      const klienSupabase = ambilKlienSupabase();
      if (proyekCloud && klienSupabase) {
        try {
          await simpanPemeriksaanCloud(klienSupabase, {
            id: idRekaman,
            proyekId: proyekCloud.id,
            kontrakId: opsi.kontrak.id,
            datasetId: datasetIdUntukRiwayat,
            status: hasil.status,
            temuan: temuanAman,
          });
          setRiwayat((prev) => [rekamanTampil, ...prev]);
        } catch {
          setPeringatanRiwayat(
            "Hasil pemeriksaan ditampilkan, tetapi riwayat belum tersimpan ke server.",
          );
        }
      } else {
        try {
          const tersimpan = await simpanPemeriksaanLokal(rekamanTampil);
          setRiwayat((prev) => [tersimpan, ...prev]);
        } catch {
          setPeringatanRiwayat(
            "Hasil pemeriksaan ditampilkan, tetapi riwayat belum tersimpan di browser ini.",
          );
        }
      }
    } catch (err) {
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Pemeriksaan dibatalkan.");
      } else {
        setGalat(
          err instanceof Error
            ? err.message
            : "Pemeriksaan kontrak gagal dijalankan.",
        );
      }
    } finally {
      setSedangProses(false);
      setSedangMemeriksa(false);
      setProgres(null);
      if (inputFileBaruRef.current) {
        inputFileBaruRef.current.value = "";
      }
    }
  }

  function batalkanPemeriksaan(): void {
    klienRef.current?.batal();
  }

  async function unduhOdcsYaml(kontrak: KontrakRekaman): Promise<void> {
    setGalat("");
    setSedangProses(true);
    try {
      const klien = await pastikanMesinSiap();
      const hasil = await klien.ekspor({
        jenis: "odcs",
        kontrak: sanitasiKontrakUntukSimpan(kontrak.isi),
        id_kontrak: kontrak.id,
      });
      if (hasil.jenis !== "odcs") {
        return;
      }
      const yamlTeks = keYaml(hasil.data);
      const blob = new Blob([yamlTeks], { type: "application/yaml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const tautan = document.createElement("a");
      tautan.href = url;
      tautan.download = `${bersihkanNamaUnduh(kontrak.nama)}-v${kontrak.versi}-odcs.yaml`;
      document.body.appendChild(tautan);
      tautan.click();
      tautan.remove();
      URL.revokeObjectURL(url);
      setInfoPesan(
        `Kontrak ODCS v3.1.0 (${kontrak.nama} v${kontrak.versi}) berhasil diunduh.`,
      );
    } catch (err) {
      setGalat(
        err instanceof Error ? err.message : "Gagal mengekspor kontrak ODCS.",
      );
    } finally {
      setSedangProses(false);
      setProgres(null);
    }
  }

  const riwayatTersaring =
    filterStatus === "semua"
      ? riwayat
      : riwayat.filter((r) => r.status === filterStatus);

  const sedangEditDraf = drafEdit !== null;
  const kontrakYangDitampilkan = sedangEditDraf
    ? drafEdit
    : (kontrakDipilih?.isi ?? null);

  if (proyekTidakDitemukan) {
    return (
      <section aria-labelledby="judul-kontrak">
        <h1
          id="judul-kontrak"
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
    <section aria-labelledby="judul-kontrak" className="min-w-0">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1
            id="judul-kontrak"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Kontrak data
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            Janji tentang bentuk data yang benar. Data yang berstatus ditolak
            tidak boleh dipakai untuk melatih model atau membuat prediksi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {kontrakAktif && (
            <label className="inline-flex cursor-pointer items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-lime">
              <span>Periksa data baru</span>
              <input
                ref={inputFileBaruRef}
                type="file"
                accept=".csv,text/csv"
                disabled={sedangProses}
                data-testid="input-periksa-file-baru"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && kontrakAktif) {
                    void jalankanPemeriksaan({
                      kontrak: kontrakAktif,
                      fileBaru: file,
                    });
                  }
                }}
                className="sr-only"
              />
            </label>
          )}

          {kontrakAktif && (
            <button
              type="button"
              disabled={sedangProses}
              data-testid="tombol-buat-versi-baru"
              onClick={() => mulaiBuatVersiBaru(kontrakAktif)}
              className="rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks hover:border-[#4a5047] disabled:opacity-45"
            >
              Buat versi baru
            </button>
          )}

          {versiDataTerbaru && !kontrakAktif && !sedangEditDraf && (
            <button
              type="button"
              disabled={sedangProses}
              data-testid="tombol-usulkan-kontrak"
              onClick={() => void usulkanKontrakDariData()}
              className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:opacity-45"
            >
              Usulkan kontrak dari data
            </button>
          )}
        </div>
      </header>

      <div className="grid min-w-0 gap-3">
        {(progres || sedangProses) && (
          <div
            role="status"
            data-testid="progres-kontrak"
            className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-garis bg-panel px-[18px] py-3 text-[13px] text-teks"
          >
            <div>
              <span className="font-medium text-lime">Memproses: </span>
              <span>
                {progres?.pesan ?? "Menjalankan pemeriksaan kontrak di browser..."}
              </span>
            </div>
            {sedangMemeriksa && (
              <button
                type="button"
                data-testid="tombol-batal-periksa"
                onClick={batalkanPemeriksaan}
                className="rounded-tombol border border-buruk bg-naik px-3 py-1 text-[12px] font-medium text-buruk"
              >
                Batalkan pemeriksaan
              </button>
            )}
          </div>
        )}

        {galat && (
          <div
            role="alert"
            data-testid="galat-kontrak"
            className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
          >
            {galat}
          </div>
        )}

        {peringatanRiwayat && (
          <div
            role="alert"
            data-testid="peringatan-riwayat-gagal"
            className="rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px] text-awas"
          >
            {peringatanRiwayat}
          </div>
        )}

        {infoPesan && (
          <div
            role="status"
            data-testid="info-kontrak"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-teks"
          >
            {infoPesan}
          </div>
        )}

        {memuatAwal || memuatAuth ? (
          <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
            Memuat kontrak dan riwayat pemeriksaan...
          </div>
        ) : !versiDataTerbaru && daftarKontrak.length === 0 ? (
          <div
            data-testid="keadaan-kosong-kontrak"
            className="rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Belum ada kontrak data
            </h2>
            <p className="m-0 mb-4 max-w-[64ch] text-[14px] text-redup">
              Tambahkan berkas data terlebih dahulu di halaman Data agar mesin
              bisa mengusulkan draf aturan kontrak untuk kamu tinjau.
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
            {/* Status kontrak versi data aktif + kontrol pemeriksaan */}
            {kontrakAktif && (
              <div
                data-testid="panel-periksa-kontrak"
                className="min-w-0 rounded-panel bg-panel p-[18px]"
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="m-0 text-[15px] font-semibold text-teks">
                      Periksa data terhadap {kontrakAktif.nama} v
                      {kontrakAktif.versi}
                    </h2>
                    {versiDataTerbaru && (
                      <div
                        data-testid="status-versi-data-kontrak"
                        className="mt-1 text-[13px] text-redup"
                      >
                        Data proyek aktif (Versi {versiDataTerbaru.nomor},{" "}
                        {versiDataTerbaru.namaFile}):{" "}
                        {!statusVersiData ? (
                          <span>Belum diperiksa dengan kontrak aktif.</span>
                        ) : statusVersiData.usang ? (
                          <span className="text-awas">
                            Hasil pemeriksaan usang (
                            {statusVersiData.alasanUsang})
                          </span>
                        ) : (
                          <strong
                            className={
                              statusVersiData.status === "ditolak"
                                ? "text-buruk"
                                : statusVersiData.status === "peringatan"
                                  ? "text-awas"
                                  : "text-baik"
                            }
                          >
                            {statusVersiData.status === "ditolak"
                              ? "Ditolak"
                              : statusVersiData.status === "peringatan"
                                ? "Peringatan"
                                : "Lolos"}
                          </strong>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[12px] text-redup">
                      <span>Desimal file baru</span>
                      <select
                        value={desimalFileBaru}
                        disabled={sedangProses}
                        data-testid="pilih-desimal-periksa"
                        onChange={(e) =>
                          setDesimalFileBaru(e.target.value as "." | ",")
                        }
                        className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-teks"
                      >
                        <option value=".">Titik (.)</option>
                        <option value=",">Koma (,)</option>
                      </select>
                    </label>

                    {versiDataTerbaru && (
                      <button
                        type="button"
                        disabled={sedangProses}
                        data-testid="tombol-periksa-data-proyek"
                        onClick={() =>
                          void jalankanPemeriksaan({ kontrak: kontrakAktif })
                        }
                        className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047] disabled:opacity-45"
                      >
                        Periksa data proyek
                      </button>
                    )}
                  </div>
                </div>

                {/* Opsi abaikan kolom (hanya untuk pemeriksaan ini, tidak mengubah kontrak tersimpan) */}
                <div className="rounded-isi border border-garis bg-naik p-3 text-[12px]">
                  <div className="mb-1.5 font-medium text-teks">
                    Abaikan kolom untuk pemeriksaan ini saja (misalnya kolom
                    target saat memeriksa data baru):
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {kontrakAktif.isi.kolom.map((k) => {
                      const dicentang = kolomDiabaikan.includes(k.nama);
                      return (
                        <label
                          key={k.nama}
                          className="inline-flex items-center gap-1.5 text-redup"
                        >
                          <input
                            type="checkbox"
                            checked={dicentang}
                            data-testid={`abaikan-kolom-${k.nama}`}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setKolomDiabaikan((prev) => [...prev, k.nama]);
                              } else {
                                setKolomDiabaikan((prev) =>
                                  prev.filter((x) => x !== k.nama),
                                );
                              }
                            }}
                            className="h-3.5 w-3.5 accent-lime"
                          />
                          <span>{k.nama}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Hasil pemeriksaan terakhir atau yang dipilih dari riwayat */}
                {hasilPeriksaTampil && (
                  <div className="mt-4 border-t border-garis pt-4">
                    <PitaKolom
                      kolomKontrak={
                        daftarKontrak.find(
                          (k) => k.id === hasilPeriksaTampil.kontrakId,
                        )?.isi.kolom ?? kontrakAktif.isi.kolom
                      }
                      temuan={hasilPeriksaTampil.temuan}
                      jumlahBaris={hasilPeriksaTampil.jumlahBaris}
                      status={hasilPeriksaTampil.status}
                      kolomDiabaikan={hasilPeriksaTampil.kolomDiabaikan}
                      judul={
                        hasilPeriksaTampil.datasetId === null
                          ? `File baru (${formatWaktu(hasilPeriksaTampil.dibuat)})`
                          : `${hasilPeriksaTampil.namaBerkas ?? "Data proyek"} (${formatWaktu(hasilPeriksaTampil.dibuat)})`
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {/* Daftar versi kontrak */}
            {daftarKontrak.length > 0 && (
              <div
                data-testid="panel-daftar-kontrak"
                className="min-w-0 rounded-panel bg-panel p-[18px]"
              >
                <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
                  Versi kontrak ({daftarKontrak.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  {daftarKontrak.map((k) => {
                    const dipilih =
                      !kontrakInduk && kontrakDipilih?.id === k.id;
                    return (
                      <button
                        key={k.id}
                        type="button"
                        data-testid={`kontrak-item-${k.versi}-${k.status}`}
                        onClick={() => pilihKontrakDariDaftar(k)}
                        className={`rounded-tombol border px-3 py-2 text-left text-[13px] ${
                          dipilih
                            ? "border-lime bg-naik text-teks"
                            : "border-garis bg-bidang text-redup hover:text-teks"
                        }`}
                      >
                        <div className="font-medium text-teks">
                          {k.nama} v{k.versi}
                        </div>
                        <div className="text-[11px]">
                          Status:{" "}
                          <span
                            className={
                              k.status === "aktif"
                                ? "text-baik"
                                : k.status === "draf"
                                  ? "text-awas"
                                  : "text-redup"
                            }
                          >
                            {k.status}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Editor atau tampilan baca saja kontrak */}
            {kontrakYangDitampilkan && (
              <div className="min-w-0 rounded-panel bg-panel p-[18px]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="m-0 text-[15px] font-semibold text-teks">
                      Aturan versi {kontrakYangDitampilkan.versi}
                    </h2>
                    <span
                      data-testid="status-kontrak-editor"
                      className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                        sedangEditDraf
                          ? "text-awas"
                          : kontrakDipilih?.status === "aktif"
                            ? "text-baik"
                            : "text-redup"
                      }`}
                    >
                      <span className="inline-block h-2 w-2 rounded-[2px] bg-current" />
                      {sedangEditDraf
                        ? "Draf (bisa diedit)"
                        : kontrakDipilih?.status === "aktif"
                          ? "Aktif (terkunci, baca saja)"
                          : "Usang (baca saja)"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {sedangEditDraf ? (
                      <>
                        {kontrakInduk && (
                          <button
                            type="button"
                            disabled={sedangProses}
                            data-testid="tombol-hitung-banding"
                            onClick={() =>
                              void (async () => {
                                if (!drafEdit || !kontrakInduk) {
                                  return;
                                }
                                setSedangProses(true);
                                try {
                                  const h = await hitungBandingkanSekarang(
                                    kontrakInduk,
                                    drafEdit,
                                  );
                                  if (
                                    bandingkanSemver(
                                      drafEdit.versi,
                                      h.versi_usulan,
                                    ) < 0
                                  ) {
                                    setDrafEdit({
                                      ...drafEdit,
                                      versi: h.versi_usulan,
                                    });
                                  }
                                } finally {
                                  setSedangProses(false);
                                }
                              })()
                            }
                            className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
                          >
                            Bandingkan versi
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={sedangProses}
                          data-testid="tombol-simpan-draf"
                          onClick={() => void simpanDraf()}
                          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
                        >
                          Simpan draf
                        </button>
                        <button
                          type="button"
                          disabled={sedangProses}
                          data-testid="tombol-buka-aktifkan"
                          onClick={() => void bukaKonfirmasiAktifkan()}
                          className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta hover:brightness-95"
                        >
                          Aktifkan kontrak
                        </button>
                      </>
                    ) : (
                      kontrakDipilih && (
                        <button
                          type="button"
                          disabled={sedangProses}
                          data-testid="tombol-unduh-odcs"
                          onClick={() => void unduhOdcsYaml(kontrakDipilih)}
                          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
                        >
                          Unduh ODCS (YAML)
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Panel ringkasan & peringatan sebelum aktivasi (C1) */}
                {konfirmasiAktifkan && drafEdit && (
                  <div
                    role="alertdialog"
                    aria-label="Konfirmasi aktifkan kontrak"
                    data-testid="panel-konfirmasi-aktifkan"
                    className="mb-4 rounded-isi border border-lime bg-naik p-4 text-[13px]"
                  >
                    <h3 className="m-0 mb-2 text-[14px] font-semibold text-teks">
                      Tinjau sebelum mengaktifkan versi {drafEdit.versi}
                    </h3>
                    <p className="mt-0 mb-2 text-teks">
                      Ringkasan: <strong>{drafEdit.kolom.length} kolom</strong>,{" "}
                      <strong>
                        {
                          drafEdit.kolom.filter((k) => k.tingkat === "tolak")
                            .length
                        }{" "}
                        kolom bertingkat tolak
                      </strong>
                      ,{" "}
                      <strong>
                        {drafEdit.kolom.filter((k) => k.data_pribadi).length}{" "}
                        kolom data pribadi
                      </strong>
                      , minimal {drafEdit.tabel.min_baris} baris.
                    </p>
                    <p className="mt-0 mb-3 text-awas">
                      Peringatan: usulan kontrak dibuat dari satu contoh data.
                      Kategori baru yang sah bisa ditolak jika daftar nilai sah
                      tidak kamu tinjau lebih dulu. Setelah aktif, kontrak ini
                      terkunci dan tidak bisa diedit.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={sedangProses}
                        data-testid="tombol-konfirmasi-aktifkan"
                        onClick={() => void aktifkanSekarang()}
                        className="rounded-tombol border border-lime bg-lime px-3.5 py-2 text-[13px] font-medium text-tinta"
                      >
                        Ya, aktifkan kontrak
                      </button>
                      <button
                        type="button"
                        onClick={() => setKonfirmasiAktifkan(false)}
                        className="rounded-tombol border border-garis bg-bidang px-3.5 py-2 text-[13px] font-medium text-teks"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}

                <EditorKontrak
                  kontrak={kontrakYangDitampilkan}
                  catatan={drafCatatan}
                  bacaSaja={!sedangEditDraf}
                  galatKolom={galatKolom}
                  galatPolaPython={galatPolaPython}
                  perbandingan={perbandingan}
                  sedangProses={sedangProses}
                  onUbahKontrak={(baru) => {
                    const versiDiubahManual =
                      drafEdit !== null && baru.versi !== drafEdit.versi;
                    setDrafEdit(baru);
                    if (kontrakInduk && !versiDiubahManual) {
                      void hitungBandingkanSekarang(kontrakInduk, baru).then(
                        (h) => {
                          setDrafEdit((sekarang) => {
                            if (!sekarang || sekarang.versi !== baru.versi) {
                              return sekarang;
                            }
                            if (
                              bandingkanSemver(
                                sekarang.versi,
                                h.versi_usulan,
                              ) < 0
                            ) {
                              return { ...sekarang, versi: h.versi_usulan };
                            }
                            return sekarang;
                          });
                        },
                      );
                    }
                  }}
                  onUbahCatatan={setDrafCatatan}
                  onValidasiPola={(namaKolom, pola) =>
                    void periksaPolaDiPython(namaKolom, pola)
                  }
                />

                {!sedangEditDraf && kontrakDipilih && (
                  <p
                    data-testid="batasan-odcs"
                    className="mt-3 mb-0 text-[12px] text-redup"
                  >
                    Batasan ekspor ODCS v3.1.0: nilai sah ditulis sebagai aturan
                    kualitas berupa teks, sedangkan tingkat tolak dan peringatan
                    belum ikut diekspor.
                  </p>
                )}
              </div>
            )}

            {/* Riwayat pemeriksaan dengan saringan status */}
            <div
              data-testid="panel-riwayat-pemeriksaan"
              className="min-w-0 rounded-panel bg-panel p-[18px]"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-teks">
                  Riwayat pemeriksaan ({riwayatTersaring.length})
                </h2>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["semua", "Semua"],
                      ["lolos", "Lolos"],
                      ["peringatan", "Peringatan"],
                      ["ditolak", "Ditolak"],
                    ] as const
                  ).map(([kode, label]) => (
                    <button
                      key={kode}
                      type="button"
                      data-testid={`filter-riwayat-${kode}`}
                      aria-pressed={filterStatus === kode}
                      onClick={() => setFilterStatus(kode)}
                      className={`rounded-tombol border px-2.5 py-1 text-[12px] font-medium ${
                        filterStatus === kode
                          ? "border-lime bg-naik text-teks"
                          : "border-garis bg-bidang text-redup hover:text-teks"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {riwayatTersaring.length === 0 ? (
                <p className="m-0 text-[13px] text-redup">
                  Belum ada riwayat pemeriksaan untuk saringan ini.
                </p>
              ) : (
                <div className="grid gap-2">
                  {riwayatTersaring.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`riwayat-item-${item.status}`}
                      onClick={() => setHasilPeriksaTampil(item)}
                      className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-isi border px-3.5 py-2.5 text-left text-[13px] ${
                        hasilPeriksaTampil?.id === item.id
                          ? "border-lime bg-naik text-teks"
                          : "border-garis bg-bidang text-redup hover:text-teks"
                      }`}
                    >
                      <div>
                        <div className="font-medium text-teks">
                          {item.datasetId === null
                            ? "File baru"
                            : (item.namaBerkas ?? "Data proyek")}{" "}
                          <span className="font-normal text-redup">
                            | {item.kontrakNama} v{item.kontrakVersi}
                          </span>
                        </div>
                        <div className="text-[12px] text-redup">
                          {formatWaktu(item.dibuat)} | {item.temuan.length}{" "}
                          aturan tercatat
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                          item.status === "ditolak"
                            ? "text-buruk"
                            : item.status === "peringatan"
                              ? "text-awas"
                              : "text-baik"
                        }`}
                      >
                        <span className="inline-block h-2 w-2 rounded-[2px] bg-current" />
                        {item.status === "ditolak"
                          ? "Ditolak"
                          : item.status === "peringatan"
                            ? "Peringatan"
                            : "Lolos"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
