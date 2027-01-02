import type { SupabaseClient } from "@supabase/supabase-js";
import type { HasilLatih, KonfigurasiLatih, TugasModel } from "@/lib/mesin/tipe";
import type {
  EksperimenRekaman,
  StatusKontrakEksperimen,
} from "@/lib/penyimpanan/indexeddb";
import type { PayloadEksperimenCloud } from "@/lib/model/penjelasan";

export interface EksperimenCloud {
  id: string;
  proyek_id: string;
  user_id: string;
  dataset_id: string;
  nama: string;
  tugas: "klasifikasi" | "regresi" | "klaster";
  konfigurasi: Record<string, unknown>;
  hasil: Record<string, unknown>;
  versi_mesin: string;
  jalur_model: string | null;
  dibuat: string;
}

export async function ambilDaftarEksperimenCloud(
  klien: SupabaseClient,
  proyekId: string,
): Promise<EksperimenCloud[]> {
  const { data, error } = await klien
    .from("eksperimen")
    .select(
      "id, proyek_id, user_id, dataset_id, nama, tugas, konfigurasi, hasil, versi_mesin, jalur_model, dibuat",
    )
    .eq("proyek_id", proyekId)
    .in("tugas", ["klasifikasi", "regresi"])
    .order("dibuat", { ascending: false });

  if (error) {
    throw new Error("Gagal mengambil riwayat eksperimen dari server.");
  }
  return (data ?? []) as EksperimenCloud[];
}

export async function simpanEksperimenCloud(
  klien: SupabaseClient,
  payload: PayloadEksperimenCloud,
): Promise<EksperimenCloud> {
  const { data, error } = await klien
    .from("eksperimen")
    .upsert(payload, { onConflict: "id" })
    .select(
      "id, proyek_id, user_id, dataset_id, nama, tugas, konfigurasi, hasil, versi_mesin, jalur_model, dibuat",
    )
    .single();

  if (error || !data) {
    throw new Error("Gagal menyimpan metadata eksperimen ke server.");
  }
  return data as EksperimenCloud;
}

export function cloudKeEksperimenRekaman(
  pemilikId: string,
  row: EksperimenCloud,
  lokalAdaModel: { tersimpan: boolean; ukuranByte: number | null },
): EksperimenRekaman {
  const cfg = (row.konfigurasi ?? {}) as Record<string, unknown>;
  const res = (row.hasil ?? {}) as unknown as HasilLatih;
  const tugas: TugasModel = row.tugas === "regresi" ? "regresi" : "klasifikasi";

  const statusMentah = String(cfg.kontrak_status ?? "tidak_ada");
  const kontrakStatus: StatusKontrakEksperimen =
    statusMentah === "lolos" ||
    statusMentah === "peringatan" ||
    statusMentah === "ditolak" ||
    statusMentah === "usang" ||
    statusMentah === "belum_diperiksa"
      ? statusMentah
      : "tidak_ada";

  const konfigurasi: KonfigurasiLatih & { acak: number } = {
    split:
      cfg.split === "grup" || cfg.split === "waktu" ? cfg.split : "acak",
    porsi_uji: Number(cfg.porsi_uji ?? 0.2),
    lipatan: Number(cfg.lipatan ?? 5),
    buang: Array.isArray(cfg.buang) ? cfg.buang.map(String) : [],
    ...(typeof cfg.kolom_grup === "string"
      ? { kolom_grup: cfg.kolom_grup }
      : {}),
    ...(typeof cfg.kolom_waktu === "string"
      ? { kolom_waktu: cfg.kolom_waktu }
      : {}),
    acak: Number(cfg.acak ?? 42),
  };

  return {
    id: row.id,
    pemilikId,
    proyekId: row.proyek_id,
    nama: row.nama,
    tugas,
    target: String(res.target ?? ""),
    datasetId: row.dataset_id,
    datasetCloudId: row.dataset_id,
    datasetVersi: Number(cfg.dataset_versi ?? 1),
    datasetNama: String(cfg.dataset_nama ?? "Data proyek"),
    datasetSha256: String(cfg.dataset_sha256 ?? ""),
    ...(cfg.dataset_desimal === "," || cfg.dataset_desimal === "."
      ? { datasetDesimal: cfg.dataset_desimal }
      : {}),
    kontrakId: typeof cfg.kontrak_id === "string" ? cfg.kontrak_id : null,
    kontrakNama:
      typeof cfg.kontrak_nama === "string" ? cfg.kontrak_nama : null,
    kontrakVersi:
      typeof cfg.kontrak_versi === "string" ? cfg.kontrak_versi : null,
    kontrakStatus,
    versiMesin: row.versi_mesin,
    hashMesin: String(cfg.hash_mesin ?? ""),
    algoritma: Array.isArray(cfg.algoritma) ? cfg.algoritma.map(String) : [],
    konfigurasi,
    kolomBocorDipakai: Array.isArray(cfg.kolom_bocor_dipakai)
      ? cfg.kolom_bocor_dipakai.map(String)
      : [],
    hasil: {
      ...res,
      konfigurasi: res.konfigurasi ?? konfigurasi,
    },
    modelTersimpan: lokalAdaModel.tersimpan,
    modelUkuranByte: lokalAdaModel.ukuranByte,
    tersinkronCloud: true,
    dibuat: row.dibuat,
  };
}
