import type {
  KolomTargetResep,
  LangkahResep,
  LaporanLangkahResep,
  TipeKolom,
} from "@/lib/mesin/tipe";

// Setara dengan POLA_PRIBADI di mesin/racik_mesin/kontrak.py
export const POLA_PRIBADI =
  /(^|_|\s)(nama|name|email|e-mail|telp|telepon|hp|phone|nik|ktp|npwp|alamat|address)(_|\s|$)/i;

export function adalahKolomPribadi(
  namaKolom: string,
  kolomPribadiKontrak: Set<string>,
): boolean {
  return kolomPribadiKontrak.has(namaKolom) || POLA_PRIBADI.test(namaKolom);
}

export function ambilKolomTerkena(
  kolom: KolomTargetResep,
  semuaKolom: string[],
): string[] {
  if (kolom === null) {
    return [...semuaKolom];
  }
  if (typeof kolom === "string") {
    return kolom ? [kolom] : [];
  }
  return Array.isArray(kolom) ? kolom.map(String).filter(Boolean) : [];
}

export function langkahKenaKolomPribadi(
  langkah: LangkahResep,
  semuaKolom: string[],
  kolomPribadiKontrak: Set<string>,
): boolean {
  const terkena = ambilKolomTerkena(langkah.kolom, semuaKolom);
  return terkena.some((c) => adalahKolomPribadi(c, kolomPribadiKontrak));
}

export function sanitasiLangkahUntukCloud(
  langkah: LangkahResep,
  semuaKolom: string[],
  kolomPribadiKontrak: Set<string>,
): LangkahResep {
  const pribadi = langkahKenaKolomPribadi(
    langkah,
    semuaKolom,
    kolomPribadiKontrak,
  );

  if (langkah.jenis === "seragamkan") {
    if (pribadi || langkah.peta_disamarkan) {
      const jumlah =
        langkah.jumlah_pasangan ?? Object.keys(langkah.peta ?? {}).length;
      return {
        jenis: "seragamkan",
        kolom: langkah.kolom,
        peta_disamarkan: true,
        jumlah_pasangan: jumlah,
      };
    }
    return {
      jenis: "seragamkan",
      kolom: langkah.kolom,
      peta: { ...(langkah.peta ?? {}) },
    };
  }

  if (langkah.jenis === "isi_kosong") {
    if (pribadi || langkah.nilai_disamarkan) {
      return {
        jenis: "isi_kosong",
        kolom: langkah.kolom,
        ...(langkah.desimal ? { desimal: langkah.desimal } : {}),
        nilai_disamarkan: true,
      };
    }
    return {
      jenis: "isi_kosong",
      kolom: langkah.kolom,
      nilai: langkah.nilai ?? "",
      ...(langkah.desimal ? { desimal: langkah.desimal } : {}),
    };
  }

  if (langkah.jenis === "ubah_tipe") {
    return {
      jenis: "ubah_tipe",
      kolom: langkah.kolom,
      ke: langkah.ke,
      ...(langkah.desimal ? { desimal: langkah.desimal } : {}),
      ...(langkah.format ? { format: langkah.format } : {}),
    };
  }

  return {
    jenis: langkah.jenis,
    kolom: langkah.kolom,
  };
}

export function sanitasiResepUntukCloud(
  resep: LangkahResep[],
  semuaKolom: string[],
  kolomPribadiKontrak: Set<string>,
): LangkahResep[] {
  return resep.map((l) =>
    sanitasiLangkahUntukCloud(l, semuaKolom, kolomPribadiKontrak),
  );
}

export function resepPunyaLangkahPribadiDisamarkan(
  resep: LangkahResep[],
  semuaKolom: string[],
  kolomPribadiKontrak: Set<string>,
): boolean {
  return resep.some((l) => {
    if (l.jenis !== "seragamkan" && l.jenis !== "isi_kosong") {
      return false;
    }
    return langkahKenaKolomPribadi(l, semuaKolom, kolomPribadiKontrak);
  });
}

export function resepBerisiPenanda(resep: unknown): boolean {
  if (!Array.isArray(resep)) {
    return false;
  }
  return resep.some((item) => {
    if (typeof item !== "object" || item === null) {
      return false;
    }
    const obj = item as Record<string, unknown>;
    return obj.peta_disamarkan === true || obj.nilai_disamarkan === true;
  });
}

export function hitungKoreksiTipeSetelahResep(
  koreksiInduk: Partial<Record<string, TipeKolom>>,
  resep: LangkahResep[],
  semuaKolom: string[],
): Partial<Record<string, TipeKolom>> {
  const hasil: Partial<Record<string, TipeKolom>> = { ...koreksiInduk };
  for (const langkah of resep) {
    if (langkah.jenis === "ubah_tipe") {
      for (const c of ambilKolomTerkena(langkah.kolom, semuaKolom)) {
        delete hasil[c];
      }
    }
  }
  return hasil;
}

export function kolomSeragamkanTanpaRapikanSpasi(
  resep: LangkahResep[],
  semuaKolom: string[],
): string[] {
  const sudahDirapikan = new Set<string>();
  const hasil: string[] = [];

  for (const langkah of resep) {
    if (langkah.jenis === "rapikan_spasi") {
      for (const c of ambilKolomTerkena(langkah.kolom, semuaKolom)) {
        sudahDirapikan.add(c);
      }
    } else if (langkah.jenis === "seragamkan") {
      for (const c of ambilKolomTerkena(langkah.kolom, semuaKolom)) {
        if (!sudahDirapikan.has(c) && !hasil.includes(c)) {
          hasil.push(c);
        }
      }
    }
  }

  return hasil;
}

export function formatKolomTarget(kolom: KolomTargetResep): string {
  if (kolom === null) {
    return "semua kolom";
  }
  if (typeof kolom === "string") {
    return kolom;
  }
  return kolom.length > 0 ? kolom.join(", ") : "belum dipilih";
}

export function labelLangkahResep(
  langkah: LangkahResep,
  opsi?: {
    samarkanPribadi?: boolean;
    semuaKolom?: string[];
    kolomPribadiKontrak?: Set<string>;
  },
): string {
  const target = formatKolomTarget(langkah.kolom);
  const pribadi =
    opsi?.samarkanPribadi &&
    opsi.semuaKolom &&
    opsi.kolomPribadiKontrak &&
    langkahKenaKolomPribadi(
      langkah,
      opsi.semuaKolom,
      opsi.kolomPribadiKontrak,
    );

  if (langkah.jenis === "rapikan_spasi") {
    return `Rapikan spasi (${target})`;
  }
  if (langkah.jenis === "hapus_duplikat") {
    return `Hapus baris kembar (${target})`;
  }
  if (langkah.jenis === "hapus_baris_kosong") {
    return `Hapus baris kosong (${target})`;
  }
  if (langkah.jenis === "ubah_tipe") {
    if (langkah.ke === "tanggal") {
      const labelFormat =
        langkah.format === "bulan_dulu"
          ? "bulan/hari/tahun"
          : langkah.format === "iso"
            ? "tahun-bulan-hari (ISO)"
            : "hari/bulan/tahun";
      return `Ubah tipe ${target} ke tanggal (${labelFormat})`;
    }
    if (langkah.ke === "desimal" || langkah.ke === "bilangan_bulat") {
      const labelTipe =
        langkah.ke === "bilangan_bulat" ? "bilangan bulat" : "desimal";
      const labelDesimal = langkah.desimal === "," ? "koma (,)" : "titik (.)";
      return `Ubah tipe ${target} ke ${labelTipe} (desimal ${labelDesimal})`;
    }
    return `Ubah tipe ${target} ke boolean`;
  }
  if (langkah.jenis === "isi_kosong") {
    if (langkah.nilai_disamarkan || pribadi) {
      return `Isi kosong pada ${target} dengan *** (disamarkan)`;
    }
    return `Isi kosong pada ${target} dengan "${langkah.nilai ?? ""}"`;
  }
  if (langkah.jenis === "seragamkan") {
    const jumlah =
      langkah.jumlah_pasangan ?? Object.keys(langkah.peta ?? {}).length;
    if (langkah.peta_disamarkan || pribadi) {
      return `Seragamkan ${target} (${jumlah} pasangan, disamarkan)`;
    }
    return `Seragamkan ${target} (${jumlah} pasangan)`;
  }
  return "Langkah pembersihan";
}

export function ringkasanLaporanResep(laporan: LaporanLangkahResep[]): {
  totalSelBerubah: number;
  totalBarisDihapus: number;
  totalGagal: number;
} {
  let totalSelBerubah = 0;
  let totalBarisDihapus = 0;
  let totalGagal = 0;
  for (const item of laporan) {
    totalSelBerubah += item.sel_berubah;
    totalBarisDihapus += item.baris_dihapus;
    totalGagal += item.gagal;
  }
  return { totalSelBerubah, totalBarisDihapus, totalGagal };
}
