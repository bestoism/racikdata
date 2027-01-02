"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import { KeadaanKosong } from "@/components/KeadaanKosong";
import { PitaKolom } from "@/components/kontrak/PitaKolom";
import { adalahUuid } from "@/lib/auth/tujuan";
import {
  daftarKontrakLokal,
  daftarPemeriksaanLokal,
  daftarVersi,
  hitungStatusKontrakVersi,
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
  type ProyekCloud,
} from "@/lib/supabase/proyek";

interface PropsBerandaProyekKlien {
  proyekId: string;
}

export function BerandaProyekKlien({ proyekId }: PropsBerandaProyekKlien) {
  const { pengguna, pemilikId, memuat: memuatAuth } = useAuth();
  const [versi, setVersi] = useState<VersiDataset[]>([]);
  const [kontrak, setKontrak] = useState<KontrakRekaman[]>([]);
  const [riwayat, setRiwayat] = useState<PemeriksaanRekaman[]>([]);
  const [proyekCloud, setProyekCloud] = useState<ProyekCloud | null>(null);
  const [tidakDitemukan, setTidakDitemukan] = useState(false);
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    if (memuatAuth) {
      return;
    }

    let aktif = true;
    async function muat(): Promise<void> {
      setMemuat(true);
      setTidakDitemukan(false);
      setProyekCloud(null);

      let pCloud: ProyekCloud | null = null;
      const klien = ambilKlienSupabase();

      if (adalahUuid(proyekId)) {
        if (!pengguna || !klien) {
          if (aktif) {
            setTidakDitemukan(true);
            setVersi([]);
            setMemuat(false);
          }
          return;
        }
        try {
          pCloud = await ambilProyekById(klien, proyekId);
          if (!aktif) {
            return;
          }
          if (!pCloud) {
            setTidakDitemukan(true);
            setVersi([]);
            setMemuat(false);
            return;
          }
          setProyekCloud(pCloud);
        } catch {
          if (aktif) {
            setTidakDitemukan(true);
            setVersi([]);
            setMemuat(false);
          }
          return;
        }
      }

      try {
        const hasil = await daftarVersi(pemilikId, proyekId);
        if (!aktif) {
          return;
        }
        setVersi(hasil);

        if (pCloud && klien) {
          const [kc, pc, dc] = await Promise.all([
            ambilDaftarKontrakCloud(klien, pCloud.id),
            ambilRiwayatPemeriksaanCloud(klien, pCloud.id),
            ambilDatasetProyekCloud(klien, pCloud.id),
          ]);
          if (aktif) {
            const kList = kc.map((r) => cloudKeKontrakRekaman(pemilikId, r));
            const petaK = new Map(kList.map((k) => [k.id, k]));
            const petaDs = new Map(
              dc.map((d) => [
                d.id,
                { nama: d.nama, sha256: d.sidik_sha256, baris: d.baris },
              ]),
            );
            setKontrak(kList);
            setRiwayat(
              pc.map((r) =>
                cloudKePemeriksaanRekaman(pemilikId, r, petaK, petaDs),
              ),
            );
          }
        } else {
          const [kl, pl] = await Promise.all([
            daftarKontrakLokal(pemilikId, proyekId),
            daftarPemeriksaanLokal(pemilikId, proyekId),
          ]);
          if (aktif) {
            setKontrak(kl);
            setRiwayat(pl);
          }
        }
      } catch {
        if (aktif) {
          setVersi([]);
        }
      } finally {
        if (aktif) {
          setMemuat(false);
        }
      }
    }

    void muat();
    return () => {
      aktif = false;
    };
  }, [memuatAuth, pemilikId, pengguna, proyekId]);

  if (memuat || memuatAuth) {
    return (
      <section aria-labelledby="judul-layar">
        <h1
          id="judul-layar"
          className="m-0 mb-3 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
        >
          Beranda proyek
        </h1>
        <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
          Memeriksa data tersimpan di browser ini...
        </div>
      </section>
    );
  }

  if (tidakDitemukan) {
    return (
      <section aria-labelledby="judul-layar">
        <h1
          id="judul-layar"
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

  if (versi.length === 0) {
    return (
      <KeadaanKosong
        judulLayar={proyekCloud ? proyekCloud.nama : "Beranda proyek"}
        deskripsiLayar={
          proyekCloud?.deskripsi ||
          "Ringkasan alur kerja dari data masuk, kontrak, pembersihan, model, sampai prediksi."
        }
        judulKosong="Proyek ini belum punya data"
        penjelasanKosong="Belum ada berkas data, kontrak aktif, atau hasil pelatihan model yang tercatat. Ringkasan baru muncul setelah kamu menambahkan data pertama."
        langkahBerikutnya="Mulai dari halaman Data untuk mengunggah berkas CSV, mengetik tabel manual, atau mencoba langsung dengan data contoh."
        aksiUtama={{
          label: "Coba dengan data contoh",
          href: `/proyek/${proyekId}/data?contoh=1`,
        }}
        aksiSekunder={{
          label: "Buka halaman Data",
          href: `/proyek/${proyekId}/data`,
        }}
      />
    );
  }

  const terbaru = versi[versi.length - 1];
  const totalKosong = terbaru.profil.kolom.reduce((s, k) => s + k.kosong, 0);
  const kontrakAktif = kontrak.find((k) => k.status === "aktif") ?? null;
  const statusVersi = hitungStatusKontrakVersi(terbaru, kontrakAktif, riwayat);
  const pemeriksaanTerakhir = riwayat[0] ?? null;

  return (
    <section aria-labelledby="judul-layar" className="min-w-0">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="judul-layar"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            {proyekCloud ? proyekCloud.nama : "Beranda proyek"}
          </h1>
          <p className="m-0 max-w-[62ch] text-[14px] text-redup">
            {proyekCloud
              ? "Metadata tersinkron dengan akun. Isi berkas CSV tersimpan di browser ini."
              : "Data tersimpan di browser ini (mode coba tanpa akun). Penyimpanan cloud masih mati."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/proyek/${proyekId}/kontrak`}
            className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
          >
            {kontrakAktif ? "Buka kontrak data" : "Buat kontrak data"}
          </Link>
          <Link
            href={`/proyek/${proyekId}/data`}
            className="inline-flex items-center rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks no-underline hover:border-[#4a5047]"
          >
            Kelola data
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks">
            {terbaru.profil.baris.toLocaleString("id-ID")}
          </div>
          <div className="text-[13px] text-redup">Baris data</div>
        </div>
        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks">
            {terbaru.profil.jumlah_kolom}
          </div>
          <div className="text-[13px] text-redup">Kolom</div>
        </div>
        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks">
            {totalKosong.toLocaleString("id-ID")}
          </div>
          <div className="text-[13px] text-redup">Sel kosong</div>
        </div>
        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks">
            {kontrakAktif ? `v${kontrakAktif.versi}` : "Belum ada"}
          </div>
          <div className="text-[13px] text-redup">
            {statusVersi
              ? statusVersi.usang
                ? "Pemeriksaan usang"
                : `Kontrak ${statusVersi.status}`
              : "Kontrak aktif"}
          </div>
        </div>
      </div>

      {pemeriksaanTerakhir && kontrakAktif && (
        <div className="mt-3 rounded-panel bg-panel p-[18px]">
          <PitaKolom
            kolomKontrak={kontrakAktif.isi.kolom}
            temuan={pemeriksaanTerakhir.temuan}
            jumlahBaris={pemeriksaanTerakhir.jumlahBaris}
            status={pemeriksaanTerakhir.status}
            kolomDiabaikan={pemeriksaanTerakhir.kolomDiabaikan}
            judul={
              pemeriksaanTerakhir.datasetId === null
                ? "Pemeriksaan terakhir: File baru"
                : `Pemeriksaan terakhir: ${pemeriksaanTerakhir.namaBerkas ?? terbaru.namaFile}`
            }
          />
        </div>
      )}

      <div className="mt-3 rounded-panel bg-panel p-[18px] text-[13px] text-redup">
        Versi terbaru: <strong className="text-teks">Versi {terbaru.nomor}</strong>{" "}
        ({terbaru.namaFile}), sidik SHA-256{" "}
        <code className="text-teks">{terbaru.sha256.slice(0, 12)}</code>.
      </div>
    </section>
  );
}
