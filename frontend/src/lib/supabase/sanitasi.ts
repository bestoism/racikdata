import type { HasilProfil, LangkahResep, TipeKolom } from "@/lib/mesin/tipe";
import type { AsalData } from "@/lib/penyimpanan/indexeddb";

export interface ProfilKolomCloud {
  nama: string;
  tipe: TipeKolom;
  kosong: number;
  kosong_persen: number;
  unik: number;
  pencilan?: number;
}

export interface ProfilCloudAman {
  baris: number;
  jumlah_kolom: number;
  duplikat: number;
  desimal: "." | ",";
  asal: AsalData;
  koreksi_tipe: Partial<Record<string, TipeKolom>>;
  versi_mesin: string;
  hash_mesin: string;
  kolom: ProfilKolomCloud[];
}

export interface PayloadDatasetCloud {
  id?: string;
  proyek_id: string;
  nama: string;
  versi: number;
  induk_id: string | null;
  sidik_sha256: string;
  baris: number;
  kolom: number;
  profil: ProfilCloudAman;
  resep: LangkahResep[];
  jalur_storage: null;
}

export function buatProfilCloudAman(input: {
  profil: HasilProfil;
  desimal: "." | ",";
  asal: AsalData;
  koreksiTipe: Partial<Record<string, TipeKolom>>;
  versiMesin: string;
  hashMesin: string;
}): ProfilCloudAman {
  // Daftar kolom yang DIIZINKAN saja: nama, tipe, kosong, kosong_persen, unik, pencilan.
  // Tidak boleh menyertakan min, maks, rata_rata, median, atau teratas.
  const kolomAman: ProfilKolomCloud[] = input.profil.kolom.map((k) => {
    const dasar: ProfilKolomCloud = {
      nama: String(k.nama),
      tipe: k.tipe,
      kosong: Number(k.kosong),
      kosong_persen: Number(k.kosong_persen),
      unik: Number(k.unik),
    };
    if (typeof k.pencilan === "number") {
      dasar.pencilan = Number(k.pencilan);
    }
    return dasar;
  });

  const koreksiAman: Partial<Record<string, TipeKolom>> = {};
  for (const [namaKolom, tipeKolom] of Object.entries(input.koreksiTipe)) {
    if (tipeKolom) {
      koreksiAman[String(namaKolom)] = tipeKolom;
    }
  }

  return {
    baris: Number(input.profil.baris),
    jumlah_kolom: Number(input.profil.jumlah_kolom),
    duplikat: Number(input.profil.duplikat),
    desimal: input.desimal === "," ? "," : ".",
    asal: input.asal,
    koreksi_tipe: koreksiAman,
    versi_mesin: String(input.versiMesin),
    hash_mesin: String(input.hashMesin),
    kolom: kolomAman,
  };
}

export function buatPayloadDatasetMetadata(input: {
  id?: string;
  proyekId: string;
  namaFile: string;
  versi: number;
  indukId: string | null;
  sha256: string;
  profil: HasilProfil;
  desimal: "." | ",";
  asal: AsalData;
  koreksiTipe: Partial<Record<string, TipeKolom>>;
  versiMesin: string;
  hashMesin: string;
  resep?: LangkahResep[];
}): PayloadDatasetCloud {
  const profilAman = buatProfilCloudAman({
    profil: input.profil,
    desimal: input.desimal,
    asal: input.asal,
    koreksiTipe: input.koreksiTipe,
    versiMesin: input.versiMesin,
    hashMesin: input.hashMesin,
  });

  return {
    ...(input.id ? { id: input.id } : {}),
    proyek_id: input.proyekId,
    nama: input.namaFile.slice(0, 120),
    versi: input.versi,
    induk_id: input.indukId,
    sidik_sha256: input.sha256,
    baris: profilAman.baris,
    kolom: profilAman.jumlah_kolom,
    profil: profilAman,
    resep: Array.isArray(input.resep) ? input.resep : [],
    jalur_storage: null,
  };
}
