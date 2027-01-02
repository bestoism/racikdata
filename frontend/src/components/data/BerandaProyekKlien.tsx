"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KeadaanKosong } from "@/components/KeadaanKosong";
import {
  daftarVersi,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";

interface PropsBerandaProyekKlien {
  proyekId: string;
}

export function BerandaProyekKlien({ proyekId }: PropsBerandaProyekKlien) {
  const [versi, setVersi] = useState<VersiDataset[]>([]);
  const [memuat, setMemuat] = useState(true);

  useEffect(() => {
    let aktif = true;
    daftarVersi(proyekId)
      .then((hasil) => {
        if (aktif) {
          setVersi(hasil);
        }
      })
      .catch(() => {
        if (aktif) {
          setVersi([]);
        }
      })
      .finally(() => {
        if (aktif) {
          setMemuat(false);
        }
      });
    return () => {
      aktif = false;
    };
  }, [proyekId]);

  if (memuat) {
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

  if (versi.length === 0) {
    return (
      <KeadaanKosong
        judulLayar="Beranda proyek"
        deskripsiLayar="Ringkasan alur kerja dari data masuk, kontrak, pembersihan, model, sampai prediksi."
        judulKosong="Proyek ini belum punya data"
        penjelasanKosong="Belum ada berkas data, kontrak aktif, atau hasil pelatihan model yang tercatat. Ringkasan baru muncul setelah kamu menambahkan data pertama."
        langkahBerikutnya="Mulai dari halaman Data untuk mengunggah berkas CSV, mengetik tabel manual, atau mencoba langsung dengan data contoh tanpa akun."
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

  return (
    <section aria-labelledby="judul-layar">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="judul-layar"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Beranda proyek
          </h1>
          <p className="m-0 max-w-[62ch] text-[14px] text-redup">
            Data tersimpan di browser ini (mode coba tanpa akun). Penyimpanan
            cloud masih mati.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/proyek/${proyekId}/data`}
            className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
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
            {versi.length}
          </div>
          <div className="text-[13px] text-redup">Versi tersimpan</div>
        </div>
      </div>

      <div className="mt-3 rounded-panel bg-panel p-[18px] text-[13px] text-redup">
        Versi terbaru: <strong className="text-teks">Versi {terbaru.nomor}</strong>{" "}
        ({terbaru.namaFile}), sidik SHA-256{" "}
        <code className="text-teks">{terbaru.sha256.slice(0, 12)}</code>.
      </div>
    </section>
  );
}
