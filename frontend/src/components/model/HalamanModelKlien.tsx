"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { HasilLatihPanel } from "@/components/model/HasilLatihPanel";
import { PengaturanLatih } from "@/components/model/PengaturanLatih";
import { RiwayatEksperimenPanel } from "@/components/model/RiwayatEksperimenPanel";
import { adalahUuid } from "@/lib/auth/tujuan";
import { ambilKolomDataPribadi } from "@/lib/kontrak/validasi";
import { KlienMesin } from "@/lib/mesin/klien";
import {
  ALGORITMA_KLASIFIKASI,
  ALGORITMA_REGRESI,
} from "@/lib/mesin/konstanta";
import {
  GalatMesin,
  type KonfigurasiLatih,
  type ProgresWorker,
  type SaranLatihan,
  type TugasModel,
} from "@/lib/mesin/tipe";
import {
  buatPayloadEksperimenCloud,
  labelAlgoritma,
  sudahPernahDinilaiDataSamaAtauTurunan,
} from "@/lib/model/penjelasan";
import {
  GalatPenyimpanan,
  daftarEksperimenLokal,
  daftarKontrakLokal,
  daftarModelLokal,
  daftarPemeriksaanLokal,
  daftarVersi,
  hitungSha256,
  hitungStatusKontrakVersi,
  simpanEksperimenLokal,
  simpanModelLokal,
  type EksperimenRekaman,
  type KontrakRekaman,
  type PemeriksaanRekaman,
  type StatusKontrakEksperimen,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import { adalahKolomPribadi } from "@/lib/resep/sanitasi";
import {
  ambilDaftarEksperimenCloud,
  cloudKeEksperimenRekaman,
  simpanEksperimenCloud,
} from "@/lib/supabase/eksperimen";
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
  type ProyekCloud,
} from "@/lib/supabase/proyek";

interface PropsHalamanModelKlien {
  proyekId: string;
}

interface DataDiWorker {
  sha256: string;
  desimal: "." | ",";
}

export function HalamanModelKlien({ proyekId }: PropsHalamanModelKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();

  const klienRef = useRef<KlienMesin | null>(null);
  const dataDiWorkerRef = useRef<DataDiWorker | null>(null);
  const versiMesinWorkerRef = useRef<string>("");
  const hashMesinWorkerRef = useRef<string>("");
  const generasiRef = useRef<number>(0);
  const pemilikSebelumnyaRef = useRef<string>(pemilikId);

  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [proyekTidakDitemukan, setProyekTidakDitemukan] = useState(false);

  const [daftarVersiData, setDaftarVersiData] = useState<VersiDataset[]>([]);
  const [kontrakProyek, setKontrakProyek] = useState<KontrakRekaman[]>([]);
  const [riwayatPeriksa, setRiwayatPeriksa] = useState<PemeriksaanRekaman[]>(
    [],
  );
  const [riwayatEksperimen, setRiwayatEksperimen] = useState<
    EksperimenRekaman[]
  >([]);

  // State alur latih
  const [versiDipilihId, setVersiDipilihId] = useState<string | null>(null);
  const [target, setTarget] = useState<string>("");
  const [tugas, setTugas] = useState<TugasModel>("klasifikasi");
  const [namaEksperimen, setNamaEksperimen] = useState<string>("");
  const [saran, setSaran] = useState<SaranLatihan | null>(null);
  const [kolomDibuang, setKolomDibuang] = useState<Set<string>>(new Set());
  const [split, setSplit] = useState<"acak" | "grup" | "waktu">("acak");
  const [porsiUjiPersen, setPorsiUjiPersen] = useState<number>(20);
  const [lipatan, setLipatan] = useState<number>(5);
  const [kolomGrup, setKolomGrup] = useState<string>("");
  const [kolomWaktu, setKolomWaktu] = useState<string>("");
  const [algoritmaDipilih, setAlgoritmaDipilih] = useState<string[]>([
    ...ALGORITMA_KLASIFIKASI,
  ]);

  const [eksperimenTampilId, setEksperimenTampilId] = useState<string | null>(
    null,
  );
  const [konfirmasiBocor, setKonfirmasiBocor] = useState<string[] | null>(null);

  // Status proses & pesan
  const [memuatAwal, setMemuatAwal] = useState<boolean>(true);
  const [sedangProses, setSedangProses] = useState<boolean>(false);
  const [progres, setProgres] = useState<ProgresWorker | null>(null);
  const [waktuBatalMs, setWaktuBatalMs] = useState<number | null>(null);
  const [galat, setGalat] = useState<string>("");
  const [infoPesan, setInfoPesan] = useState<string>("");
  const [peringatanCloud, setPeringatanCloud] = useState<string>("");

  const versiDipilih = useMemo(
    () =>
      daftarVersiData.find((v) => v.id === versiDipilihId) ??
      (daftarVersiData.length > 0
        ? daftarVersiData[daftarVersiData.length - 1]
        : null),
    [daftarVersiData, versiDipilihId],
  );

  const kontrakAktif = useMemo(
    () => kontrakProyek.find((k) => k.status === "aktif") ?? null,
    [kontrakProyek],
  );

  const kolomPribadiKontrak = useMemo(() => {
    const hasil = new Set<string>();
    const acuan = kontrakAktif ?? kontrakProyek[0] ?? null;
    if (acuan) {
      for (const c of ambilKolomDataPribadi(acuan.isi)) {
        hasil.add(c);
      }
    }
    return hasil;
  }, [kontrakAktif, kontrakProyek]);

  const statusKontrakObj = useMemo(
    () => hitungStatusKontrakVersi(versiDipilih, kontrakAktif, riwayatPeriksa),
    [versiDipilih, kontrakAktif, riwayatPeriksa],
  );

  const statusKontrak: StatusKontrakEksperimen = useMemo(() => {
    if (!kontrakAktif) {
      return "tidak_ada";
    }
    if (!statusKontrakObj) {
      return "belum_diperiksa";
    }
    if (statusKontrakObj.usang) {
      return "usang";
    }
    return statusKontrakObj.status;
  }, [kontrakAktif, statusKontrakObj]);

  const ujiTidakNetral = useMemo(
    () =>
      sudahPernahDinilaiDataSamaAtauTurunan(
        versiDipilih,
        target,
        daftarVersiData,
        riwayatEksperimen,
      ),
    [versiDipilih, target, daftarVersiData, riwayatEksperimen],
  );

  const eksperimenTampil = useMemo(
    () => riwayatEksperimen.find((e) => e.id === eksperimenTampilId) ?? null,
    [riwayatEksperimen, eksperimenTampilId],
  );

  useEffect(() => {
    return () => {
      klienRef.current?.tutup();
      klienRef.current = null;
      dataDiWorkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (pemilikSebelumnyaRef.current !== pemilikId) {
      pemilikSebelumnyaRef.current = pemilikId;
      generasiRef.current += 1;
      klienRef.current?.batal();
      dataDiWorkerRef.current = null;
      Promise.resolve().then(() => {
        setDaftarVersiData([]);
        setKontrakProyek([]);
        setRiwayatPeriksa([]);
        setRiwayatEksperimen([]);
        setVersiDipilihId(null);
        setTarget("");
        setSaran(null);
        setKolomDibuang(new Set());
        setEksperimenTampilId(null);
        setKonfirmasiBocor(null);
      });
    }
  }, [pemilikId]);

  function ambilKlien(): KlienMesin {
    if (!klienRef.current) {
      klienRef.current = new KlienMesin();
    }
    return klienRef.current;
  }

  const pastikanDataDiWorker = useCallback(
    async (
      versi: VersiDataset,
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
        versiMesinWorkerRef.current = infoMuat.versi.racik_mesin;
        hashMesinWorkerRef.current = infoMuat.versi.hash_mesin;
        dataDiWorkerRef.current = null;
      }

      // Cocokkan SHA-256 dan tanda desimal sebelum menyarankan atau melatih.
      const cocok =
        klien.punyaData &&
        dataDiWorkerRef.current?.sha256 === versi.sha256 &&
        dataDiWorkerRef.current?.desimal === versi.desimal;

      if (!cocok) {
        setProgres({
          tahap: "baca",
          pesan: `Membaca Versi ${versi.nomor} (${versi.namaFile}) ke mesin...`,
        });
        await klien.baca(versi.bytes, versi.desimal);
        if (generasi !== generasiRef.current) {
          return null;
        }
        dataDiWorkerRef.current = {
          sha256: versi.sha256,
          desimal: versi.desimal,
        };
      }

      return klien;
    },
    [],
  );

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
      const [lokalVersi, lokalEks, lokalModel] = await Promise.all([
        daftarVersi(pemilikId, proyekId),
        daftarEksperimenLokal(pemilikId, proyekId),
        daftarModelLokal(pemilikId, proyekId),
      ]);
      setDaftarVersiData(lokalVersi);

      const petaModel = new Map(lokalModel.map((m) => [m.eksperimenId, m]));

      if (proyekAktifCloud && klienSupabase) {
        const [kc, pc, dc, ec] = await Promise.all([
          ambilDaftarKontrakCloud(klienSupabase, proyekAktifCloud.id),
          ambilRiwayatPemeriksaanCloud(klienSupabase, proyekAktifCloud.id),
          ambilDatasetProyekCloud(klienSupabase, proyekAktifCloud.id),
          ambilDaftarEksperimenCloud(klienSupabase, proyekAktifCloud.id),
        ]);

        const kList = kc.map((row) => cloudKeKontrakRekaman(pemilikId, row));
        const petaK = new Map(kList.map((k) => [k.id, k]));
        const petaDs = new Map(
          dc.map((d) => [
            d.id,
            { nama: d.nama, sha256: d.sidik_sha256, baris: d.baris },
          ]),
        );

        setKontrakProyek(kList);
        setRiwayatPeriksa(
          pc.map((row) =>
            cloudKePemeriksaanRekaman(pemilikId, row, petaK, petaDs),
          ),
        );

        // Gabungkan eksperimen lokal (termasuk yang belum tersinkron) dan eksperimen cloud.
        const gabung = new Map<string, EksperimenRekaman>();
        for (const row of ec) {
          const mod = petaModel.get(row.id);
          gabung.set(
            row.id,
            cloudKeEksperimenRekaman(pemilikId, row, {
              tersimpan: Boolean(mod),
              ukuranByte: mod ? mod.ukuranByte : null,
            }),
          );
        }
        for (const item of lokalEks) {
          if (!gabung.has(item.id) || !item.tersinkronCloud) {
            gabung.set(item.id, item);
          } else {
            // Utamakan hasil lokal penuh (termasuk kelas/matriks lokal jika disamarkan di cloud).
            gabung.set(item.id, { ...item, tersinkronCloud: true });
          }
        }
        const terurut = Array.from(gabung.values()).sort((a, b) =>
          b.dibuat.localeCompare(a.dibuat),
        );
        setRiwayatEksperimen(terurut);
      } else {
        const [kl, pl] = await Promise.all([
          daftarKontrakLokal(pemilikId, proyekId),
          daftarPemeriksaanLokal(pemilikId, proyekId),
        ]);
        setKontrakProyek(kl);
        setRiwayatPeriksa(pl);
        setRiwayatEksperimen(lokalEks);
      }

      if (lokalVersi.length > 0) {
        const terbaru = lokalVersi[lokalVersi.length - 1];
        setVersiDipilihId((prev) =>
          prev && lokalVersi.some((v) => v.id === prev) ? prev : terbaru.id,
        );
      } else {
        setVersiDipilihId(null);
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
        await muatSemuaData();
      }
    });
    return () => {
      aktif = false;
    };
  }, [memuatAuth, muatSemuaData]);

  const muatSaranLatihan = useCallback(
    async (versi: VersiDataset, kolomTarget: string) => {
      if (!kolomTarget) {
        return;
      }
      const generasi = ++generasiRef.current;
      setSedangProses(true);
      setGalat("");
      setSaran(null);

      try {
        const klien = await pastikanDataDiWorker(versi, generasi);
        if (!klien || generasi !== generasiRef.current) {
          return;
        }

        const hasilSaran = await klien.sarankanLatihan(kolomTarget, (p) => {
          if (generasi === generasiRef.current) {
            setProgres(p);
          }
        });
        if (generasi !== generasiRef.current) {
          return;
        }

        setSaran(hasilSaran);
        setTugas(hasilSaran.tugas);
        setNamaEksperimen(`${kolomTarget} (${hasilSaran.tugas})`);
        setKolomDibuang(new Set(hasilSaran.buang.map((b) => b.kolom)));
        setAlgoritmaDipilih(
          hasilSaran.tugas === "klasifikasi"
            ? [...ALGORITMA_KLASIFIKASI]
            : [...ALGORITMA_REGRESI],
        );
      } catch (err) {
        if (generasi !== generasiRef.current) {
          return;
        }
        if (err instanceof GalatMesin && err.kode === "dibatalkan") {
          setInfoPesan("Penyusunan saran dibatalkan.");
        } else {
          setGalat(
            err instanceof Error
              ? err.message
              : "Gagal menyusun saran pelatihan.",
          );
        }
      } finally {
        if (generasi === generasiRef.current) {
          setSedangProses(false);
          setProgres(null);
        }
      }
    },
    [pastikanDataDiWorker],
  );

  function ubahVersiDipilih(idBaru: string): void {
    generasiRef.current += 1;
    setVersiDipilihId(idBaru);
    setTarget("");
    setSaran(null);
    setKolomDibuang(new Set());
    setEksperimenTampilId(null);
    setKonfirmasiBocor(null);
    setGalat("");
    setInfoPesan("");
  }

  function ubahTargetDipilih(targetBaru: string): void {
    generasiRef.current += 1;
    setTarget(targetBaru);
    setSaran(null);
    setKolomDibuang(new Set());
    setEksperimenTampilId(null);
    setKonfirmasiBocor(null);
    setGalat("");
    setInfoPesan("");
    if (targetBaru && versiDipilih) {
      void muatSaranLatihan(versiDipilih, targetBaru);
    }
  }

  function ubahTugasDipilih(tugasBaru: TugasModel): void {
    generasiRef.current += 1;
    setTugas(tugasBaru);
    setSaran(null);
    setEksperimenTampilId(null);
    setKonfirmasiBocor(null);
    setGalat("");
    setAlgoritmaDipilih(
      tugasBaru === "klasifikasi"
        ? [...ALGORITMA_KLASIFIKASI]
        : [...ALGORITMA_REGRESI],
    );
    if (target) {
      setNamaEksperimen(`${target} (${tugasBaru})`);
      if (versiDipilih) {
        const generasi = generasiRef.current;
        void (async () => {
          setSedangProses(true);
          try {
            const klien = await pastikanDataDiWorker(versiDipilih, generasi);
            if (!klien || generasi !== generasiRef.current) {
              return;
            }
            const temuan = await klien.cekKebocoran(target, tugasBaru);
            if (generasi !== generasiRef.current) {
              return;
            }
            setSaran({
              tugas: tugasBaru,
              alasan: "Tugas dipilih manual oleh pengguna.",
              temuan,
              buang: temuan
                .filter((t) => t.kolom !== null)
                .map((t) => ({ kolom: t.kolom!, alasan: t.pesan })),
            });
          } catch (err) {
            if (generasi === generasiRef.current) {
              setGalat(
                err instanceof Error
                  ? err.message
                  : "Target tidak cocok dengan jenis tugas yang dipilih.",
              );
            }
          } finally {
            if (generasi === generasiRef.current) {
              setSedangProses(false);
              setProgres(null);
            }
          }
        })();
      }
    }
  }

  function toggleBuangKolom(kolom: string): void {
    setKonfirmasiBocor(null);
    setKolomDibuang((prev) => {
      const baru = new Set(prev);
      if (baru.has(kolom)) {
        baru.delete(kolom);
      } else {
        baru.add(kolom);
      }
      return baru;
    });
  }

  function toggleAlgoritma(alg: string): void {
    setAlgoritmaDipilih((prev) =>
      prev.includes(alg) ? prev.filter((x) => x !== alg) : [...prev, alg],
    );
  }

  async function kirimMetadataEksperimenKeCloud(
    eks: EksperimenRekaman,
  ): Promise<EksperimenRekaman> {
    const klienSupabase = ambilKlienSupabase();
    if (!proyekCloud || !pengguna || !klienSupabase) {
      return eks;
    }
    if (!eks.datasetCloudId) {
      throw new Error(
        "Metadata versi data belum ada di server. Sinkronkan data terlebih dahulu.",
      );
    }

    const payload = buatPayloadEksperimenCloud({
      eksperimen: eks,
      proyekCloudId: proyekCloud.id,
      datasetCloudId: eks.datasetCloudId,
      kolomPribadiKontrak,
    });
    await simpanEksperimenCloud(klienSupabase, payload);

    const diperbarui: EksperimenRekaman = { ...eks, tersinkronCloud: true };
    await simpanEksperimenLokal(diperbarui);
    setRiwayatEksperimen((prev) =>
      prev.map((item) => (item.id === diperbarui.id ? diperbarui : item)),
    );
    return diperbarui;
  }

  async function mulaiLatih(sudahKonfirmasiBocor: boolean): Promise<void> {
    setGalat("");
    setInfoPesan("");
    setPeringatanCloud("");
    setWaktuBatalMs(null);

    if (!versiDipilih) {
      setGalat("Belum ada data untuk dilatih.");
      return;
    }
    if (statusKontrak === "ditolak") {
      setGalat(
        "Data berstatus ditolak oleh kontrak aktif tidak boleh dilatih.",
      );
      return;
    }
    if (!target) {
      setGalat("Pilih kolom target terlebih dahulu.");
      return;
    }
    if (porsiUjiPersen < 10 || porsiUjiPersen > 50) {
      setGalat("Porsi data uji harus antara 10 sampai 50 persen.");
      return;
    }
    if (lipatan < 2 || lipatan > 10) {
      setGalat("Jumlah lipatan validasi silang harus antara 2 sampai 10.");
      return;
    }
    if (split === "grup" && !kolomGrup) {
      setGalat("Pilih kolom grup untuk pembagian data per grup.");
      return;
    }
    if (split === "waktu" && !kolomWaktu) {
      setGalat("Pilih kolom tanggal untuk pembagian data urut waktu.");
      return;
    }
    if (algoritmaDipilih.length === 0) {
      setGalat("Pilih minimal satu algoritma untuk dibandingkan dengan tebakan dasar.");
      return;
    }

    const fiturTersisa = versiDipilih.profil.kolom
      .map((k) => k.nama)
      .filter(
        (c) =>
          c !== target &&
          !kolomDibuang.has(c) &&
          (split !== "grup" || c !== kolomGrup) &&
          (split !== "waktu" || c !== kolomWaktu),
      );
    if (fiturTersisa.length === 0) {
      setGalat("Tidak ada fitur yang tersisa. Aktifkan minimal satu kolom fitur.");
      return;
    }

    // Konfirmasi wajib hanya untuk kolom yang terdeteksi terlalu_sempurna (mirip_id cukup peringatan).
    const bocorDipakai = (saran?.temuan ?? [])
      .filter(
        (t) =>
          t.jenis === "terlalu_sempurna" &&
          t.kolom !== null &&
          fiturTersisa.includes(t.kolom),
      )
      .map((t) => t.kolom!);

    if (bocorDipakai.length > 0 && !sudahKonfirmasiBocor) {
      setKonfirmasiBocor(bocorDipakai);
      return;
    }

    setKonfirmasiBocor(null);
    const generasi = ++generasiRef.current;
    setSedangProses(true);

    try {
      const klien = await pastikanDataDiWorker(versiDipilih, generasi);
      if (!klien || generasi !== generasiRef.current) {
        return;
      }

      const cfg: KonfigurasiLatih = {
        split,
        porsi_uji: porsiUjiPersen / 100,
        lipatan,
        buang: Array.from(kolomDibuang),
        ...(split === "grup" ? { kolom_grup: kolomGrup } : {}),
        ...(split === "waktu" ? { kolom_waktu: kolomWaktu } : {}),
      };

      const hasil = await klien.latih(
        {
          target,
          tugas,
          algoritma: algoritmaDipilih,
          cfg,
          status_kontrak: statusKontrak,
        },
        (p) => {
          if (generasi === generasiRef.current) {
            setProgres({
              ...p,
              pesan: p.algoritma
                ? `Melatih ${labelAlgoritma(p.algoritma)} (${p.selesai ?? 1} dari ${p.total ?? algoritmaDipilih.length + 1})...`
                : p.pesan,
            });
          }
        },
      );
      if (generasi !== generasiRef.current) {
        return;
      }

      // Ekspor model joblib dari worker dan simpan HANYA di IndexedDB (jangan kirim ke Supabase).
      const idEksperimen = crypto.randomUUID();
      const waktuSekarang = new Date().toISOString();
      const versiMesinAktual = versiMesinWorkerRef.current;
      const hashMesinAktual = hashMesinWorkerRef.current;

      let modelTersimpan = false;
      let modelUkuranByte: number | null = null;
      let modelGalat: string | undefined;

      try {
        setProgres({
          tahap: "simpan_model",
          pesan: "Menyimpan model joblib ke penyimpanan browser...",
        });
        const eksporModel = await klien.ekspor({ jenis: "model" });
        if (generasi !== generasiRef.current) {
          return;
        }
        if (eksporModel.jenis === "model") {
          modelUkuranByte = eksporModel.buffer.byteLength;
          const sha256Model = await hitungSha256(eksporModel.buffer);
          try {
            await simpanModelLokal({
              pemilikId,
              proyekId,
              eksperimenId: idEksperimen,
              datasetId: versiDipilih.id,
              versiMesin: versiMesinAktual,
              sha256: sha256Model,
              bytes: eksporModel.buffer,
              dibuat: waktuSekarang,
            });
            modelTersimpan = true;
          } catch (errMod) {
            modelTersimpan = false;
            modelGalat =
              errMod instanceof GalatPenyimpanan
                ? errMod.message
                : "Penyimpanan browser penuh sehingga berkas model tidak tersimpan.";
          }
        }
      } catch {
        modelTersimpan = false;
        modelGalat = "Gagal mengekspor berkas model joblib di browser.";
      }

      if (generasi !== generasiRef.current) {
        return;
      }

      const rekamanBaru: EksperimenRekaman = {
        id: idEksperimen,
        pemilikId,
        proyekId,
        nama:
          namaEksperimen.trim().slice(0, 120) || `${target} (${tugas})`,
        tugas,
        target,
        datasetId: versiDipilih.id,
        datasetCloudId: versiDipilih.datasetCloudId ?? null,
        datasetVersi: versiDipilih.nomor,
        datasetNama: versiDipilih.namaFile,
        datasetSha256: versiDipilih.sha256,
        datasetDesimal: versiDipilih.desimal,
        kontrakId: kontrakAktif?.id ?? null,
        kontrakNama: kontrakAktif?.nama ?? null,
        kontrakVersi: kontrakAktif?.versi ?? null,
        kontrakStatus: statusKontrak,
        versiMesin: versiMesinAktual,
        hashMesin: hashMesinAktual,
        algoritma: [...algoritmaDipilih],
        konfigurasi: hasil.konfigurasi,
        kolomBocorDipakai: bocorDipakai,
        hasil,
        modelTersimpan,
        modelUkuranByte,
        modelGalat,
        tersinkronCloud: false,
        dibuat: waktuSekarang,
      };

      // 1. Simpan riwayat eksperimen ke IndexedDB lebih dulu.
      await simpanEksperimenLokal(rekamanBaru);
      setRiwayatEksperimen((prev) => [rekamanBaru, ...prev]);
      setEksperimenTampilId(rekamanBaru.id);

      // 2. Jika proyek akun, kirim metadata allowlist ke Supabase (retry memakai UUID sama).
      if (proyekCloud && pengguna) {
        try {
          await kirimMetadataEksperimenKeCloud(rekamanBaru);
        } catch {
          setPeringatanCloud(
            "Hasil eksperimen dan model tetap tersimpan di browser ini, tetapi metadata belum terkirim ke server. Kamu bisa mencoba kirim ulang tanpa membuat kembaran.",
          );
        }
      }

      setInfoPesan(
        hasil.pemenang === "dasar"
          ? "Pelatihan selesai, tetapi belum ada model yang mengalahkan tebakan dasar."
          : `Pelatihan selesai. Pemenang validasi silang: ${labelAlgoritma(hasil.pemenang)}.`,
      );
    } catch (err) {
      if (generasi !== generasiRef.current) {
        return;
      }
      if (err instanceof GalatMesin && err.kode === "dibatalkan") {
        setInfoPesan("Pelatihan dibatalkan. Tidak ada eksperimen yang disimpan.");
      } else {
        setGalat(
          err instanceof Error
            ? err.message
            : "Pelatihan model gagal dijalankan.",
        );
      }
    } finally {
      if (generasi === generasiRef.current) {
        setSedangProses(false);
        setProgres(null);
      }
    }
  }

  function batalkanProses(): void {
    const mulai = performance.now();
    generasiRef.current += 1;
    klienRef.current?.batal();
    dataDiWorkerRef.current = null;
    setSedangProses(false);
    setProgres(null);
    const durasi = Math.max(0, Math.round(performance.now() - mulai));
    setWaktuBatalMs(durasi);
    setInfoPesan(
      "Pelatihan dibatalkan. Tidak ada eksperimen yang disimpan dan worker siap untuk latihan berikutnya.",
    );
  }

  async function ulangiKirimCloud(eks: EksperimenRekaman): Promise<void> {
    setSedangProses(true);
    setPeringatanCloud("");
    setGalat("");
    try {
      await kirimMetadataEksperimenKeCloud(eks);
      setInfoPesan(
        `Metadata eksperimen "${eks.nama}" berhasil dikirim ke server tanpa membuat kembaran.`,
      );
    } catch (err) {
      setPeringatanCloud(
        err instanceof Error
          ? err.message
          : "Pengiriman ulang metadata ke server masih gagal. Hasil lokal tetap aman.",
      );
    } finally {
      setSedangProses(false);
    }
  }

  if (proyekTidakDitemukan) {
    return (
      <section aria-labelledby="judul-model">
        <h1
          id="judul-model"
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
    <section aria-labelledby="judul-model" className="min-w-0">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1
            id="judul-model"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Latih model
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            Pilih versi data, target, pembagian data, dan algoritma. Data uji
            disimpan terpisah dan hanya dinilai satu kali untuk pemenang.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {versiDipilih && (
            <button
              type="button"
              disabled={
                sedangProses || !target || statusKontrak === "ditolak"
              }
              data-testid="tombol-mulai-latih"
              onClick={() => void mulaiLatih(false)}
              className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:opacity-45"
            >
              Mulai latih
            </button>
          )}
        </div>
      </header>

      <div className="grid min-w-0 gap-3">
        {(sedangProses || progres) && (
          <div
            role="status"
            data-testid="progres-latih-model"
            className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-garis bg-panel px-[18px] py-3 text-[13px] text-teks"
          >
            <div>
              <span className="font-medium text-lime">Memproses: </span>
              <span data-testid="teks-progres-latih">
                {progres?.pesan ?? "Menjalankan pelatihan di browser..."}
              </span>
            </div>
            <button
              type="button"
              data-testid="tombol-batal-latih"
              onClick={batalkanProses}
              className="rounded-tombol border border-buruk bg-naik px-3 py-1 text-[12px] font-medium text-buruk"
            >
              Batalkan
            </button>
          </div>
        )}

        {waktuBatalMs !== null && (
          <div
            data-testid="waktu-batal-model"
            className="sr-only"
          >
            {waktuBatalMs}
          </div>
        )}

        {galat && (
          <div
            role="alert"
            data-testid="galat-model"
            className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
          >
            {galat}
          </div>
        )}

        {peringatanCloud && (
          <div
            role="alert"
            data-testid="peringatan-eksperimen-cloud-gagal"
            className="rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px] text-awas"
          >
            {peringatanCloud}
          </div>
        )}

        {infoPesan && (
          <div
            role="status"
            data-testid="info-model"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-teks"
          >
            {infoPesan}
          </div>
        )}

        {/* Konfirmasi khusus jika kolom terlalu_sempurna (bocor) tetap dipakai */}
        {konfirmasiBocor && (
          <div
            role="alertdialog"
            aria-label="Konfirmasi kolom berpotensi bocor"
            data-testid="konfirmasi-kolom-bocor"
            className="rounded-panel border border-buruk bg-panel p-[18px] text-[13px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-buruk">
              Konfirmasi pemakaian kolom yang berpotensi bocor
            </h2>
            <p className="mt-0 mb-3 text-teks">
              Kolom <strong>{konfirmasiBocor.join(", ")}</strong> terdeteksi
              terlalu sempurna menebak target. Jika tetap dipakai, pemakaian
              kolom ini akan dicatat di hasil eksperimen. Yakin tetap melatih?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={sedangProses}
                data-testid="tombol-konfirmasi-bocor"
                onClick={() => void mulaiLatih(true)}
                className="rounded-tombol border border-buruk bg-buruk px-3.5 py-2 text-[13px] font-medium text-tinta"
              >
                Ya, tetap latih dengan kolom ini
              </button>
              <button
                type="button"
                onClick={() => setKonfirmasiBocor(null)}
                className="rounded-tombol border border-garis bg-naik px-3.5 py-2 text-[13px] font-medium text-teks"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {memuatAwal || memuatAuth ? (
          <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
            Memuat data dan riwayat eksperimen...
          </div>
        ) : !versiDipilih ? (
          <div
            data-testid="keadaan-kosong-model"
            className="rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Belum ada data untuk dilatih
            </h2>
            <p className="m-0 mb-4 max-w-[64ch] text-[14px] text-redup">
              Tambahkan berkas CSV di halaman Data terlebih dahulu. Pelatihan
              berjalan di Web Worker browser dan model joblib hanya disimpan di
              browser ini.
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
            <PengaturanLatih
              proyekId={proyekId}
              daftarVersi={daftarVersiData}
              versiDipilih={versiDipilih}
              statusKontrak={statusKontrak}
              kontrakLabel={
                kontrakAktif
                  ? `${kontrakAktif.nama} v${kontrakAktif.versi}`
                  : null
              }
              alasanKontrakUsang={statusKontrakObj?.alasanUsang}
              target={target}
              tugas={tugas}
              namaEksperimen={namaEksperimen}
              saran={saran}
              kolomDibuang={kolomDibuang}
              split={split}
              porsiUjiPersen={porsiUjiPersen}
              lipatan={lipatan}
              kolomGrup={kolomGrup}
              kolomWaktu={kolomWaktu}
              algoritmaDipilih={algoritmaDipilih}
              ujiTidakNetral={ujiTidakNetral}
              sedangProses={sedangProses}
              onUbahVersi={ubahVersiDipilih}
              onUbahTarget={ubahTargetDipilih}
              onUbahTugas={ubahTugasDipilih}
              onUbahNamaEksperimen={setNamaEksperimen}
              onToggleBuangKolom={toggleBuangKolom}
              onUbahSplit={setSplit}
              onUbahPorsiUji={setPorsiUjiPersen}
              onUbahLipatan={setLipatan}
              onUbahKolomGrup={setKolomGrup}
              onUbahKolomWaktu={setKolomWaktu}
              onToggleAlgoritma={toggleAlgoritma}
              onMuatUlangSaran={() => {
                if (versiDipilih && target) {
                  void muatSaranLatihan(versiDipilih, target);
                }
              }}
            />

            {eksperimenTampil && (
              <HasilLatihPanel
                eksperimen={eksperimenTampil}
                targetPribadi={adalahKolomPribadi(
                  eksperimenTampil.target,
                  kolomPribadiKontrak,
                )}
              />
            )}

            <RiwayatEksperimenPanel
              riwayat={riwayatEksperimen}
              eksperimenAktifId={eksperimenTampil?.id ?? null}
              adalahProyekCloud={Boolean(proyekCloud)}
              sedangProses={sedangProses}
              onPilihEksperimen={(eks) => setEksperimenTampilId(eks.id)}
              onUlangiKirimCloud={(eks) => void ulangiKirimCloud(eks)}
            />
          </>
        )}
      </div>
    </section>
  );
}
