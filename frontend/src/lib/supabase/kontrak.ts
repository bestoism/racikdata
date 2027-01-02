import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sanitasiKontrakUntukSimpan,
  sanitasiTemuanUntukSimpan,
} from "@/lib/kontrak/validasi";
import type { KontrakData, TemuanKontrak } from "@/lib/mesin/tipe";
import type {
  KontrakRekaman,
  PemeriksaanRekaman,
} from "@/lib/penyimpanan/indexeddb";

export interface KontrakCloud {
  id: string;
  proyek_id: string;
  user_id: string;
  nama: string;
  versi: string;
  status: "draf" | "aktif" | "usang";
  isi: KontrakData;
  catatan: string;
  dibuat: string;
}

export interface PemeriksaanCloud {
  id: string;
  proyek_id: string;
  user_id: string;
  kontrak_id: string;
  dataset_id: string | null;
  sumber: "web" | "api";
  status: "lolos" | "peringatan" | "ditolak";
  temuan: TemuanKontrak[];
  dibuat: string;
}

export function cloudKeKontrakRekaman(
  pemilikId: string,
  row: KontrakCloud,
): KontrakRekaman {
  return {
    id: row.id,
    pemilikId,
    proyekId: row.proyek_id,
    nama: row.nama,
    versi: row.versi,
    status: row.status,
    isi: {
      ...row.isi,
      nama: row.nama,
      versi: row.versi,
      status: row.status,
    },
    catatan: row.catatan ?? "",
    dibuat: row.dibuat,
  };
}

export function cloudKePemeriksaanRekaman(
  pemilikId: string,
  row: PemeriksaanCloud,
  petaKontrak: Map<string, KontrakRekaman>,
  petaDatasetNama: Map<string, { nama: string; sha256: string; baris: number }>,
): PemeriksaanRekaman {
  const kontrak = petaKontrak.get(row.kontrak_id);
  const ds = row.dataset_id ? petaDatasetNama.get(row.dataset_id) : undefined;
  return {
    id: row.id,
    pemilikId,
    proyekId: row.proyek_id,
    kontrakId: row.kontrak_id,
    kontrakNama: kontrak?.nama ?? "Kontrak data",
    kontrakVersi: kontrak?.versi ?? "-",
    datasetId: row.dataset_id,
    datasetSha256: ds?.sha256 ?? null,
    namaBerkas: row.dataset_id ? (ds?.nama ?? "Data proyek") : null,
    jumlahBaris: ds?.baris ?? 0,
    kolomDiabaikan: [],
    sumber: row.sumber,
    status: row.status,
    temuan: Array.isArray(row.temuan) ? row.temuan : [],
    dibuat: row.dibuat,
  };
}

export async function ambilDaftarKontrakCloud(
  klien: SupabaseClient,
  proyekId: string,
): Promise<KontrakCloud[]> {
  const { data, error } = await klien
    .from("kontrak")
    .select("id, proyek_id, user_id, nama, versi, status, isi, catatan, dibuat")
    .eq("proyek_id", proyekId)
    .order("dibuat", { ascending: false });

  if (error) {
    throw new Error("Gagal mengambil daftar kontrak dari server.");
  }
  return (data ?? []) as KontrakCloud[];
}

export async function buatDrafKontrakCloud(
  klien: SupabaseClient,
  input: {
    id?: string;
    proyekId: string;
    nama: string;
    versi: string;
    isi: KontrakData;
    catatan?: string;
  },
): Promise<KontrakCloud> {
  // Sanitasi ketat termasuk pada draf: kolom data pribadi tidak boleh membawa nilai_sah.
  const isiBersih = sanitasiKontrakUntukSimpan({
    ...input.isi,
    nama: input.nama.trim(),
    versi: input.versi.trim(),
    status: "draf",
  });

  const { data, error } = await klien
    .from("kontrak")
    .insert({
      id: input.id ?? crypto.randomUUID(),
      proyek_id: input.proyekId,
      nama: isiBersih.nama,
      versi: isiBersih.versi,
      status: "draf",
      isi: isiBersih,
      catatan: (input.catatan ?? "").trim().slice(0, 1000),
    })
    .select("id, proyek_id, user_id, nama, versi, status, isi, catatan, dibuat")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error(
        `Nomor versi ${isiBersih.versi} sudah ada untuk kontrak ${isiBersih.nama}.`,
      );
    }
    throw new Error("Gagal menyimpan draf kontrak ke server.");
  }
  return data as KontrakCloud;
}

export async function ubahDrafKontrakCloud(
  klien: SupabaseClient,
  kontrakId: string,
  input: {
    nama: string;
    versi: string;
    isi: KontrakData;
    catatan?: string;
  },
): Promise<KontrakCloud> {
  const isiBersih = sanitasiKontrakUntukSimpan({
    ...input.isi,
    nama: input.nama.trim(),
    versi: input.versi.trim(),
    status: "draf",
  });

  const { data, error } = await klien
    .from("kontrak")
    .update({
      nama: isiBersih.nama,
      versi: isiBersih.versi,
      isi: isiBersih,
      catatan: (input.catatan ?? "").trim().slice(0, 1000),
    })
    .eq("id", kontrakId)
    .select("id, proyek_id, user_id, nama, versi, status, isi, catatan, dibuat")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error(
        `Nomor versi ${isiBersih.versi} sudah ada untuk kontrak ${isiBersih.nama}.`,
      );
    }
    throw new Error(
      error?.message || "Gagal memperbarui draf kontrak di server.",
    );
  }
  return data as KontrakCloud;
}

export async function aktifkanKontrakCloud(
  klien: SupabaseClient,
  kontrakId: string,
): Promise<void> {
  const { error } = await klien.rpc("aktifkan_kontrak", { p_id: kontrakId });
  if (error) {
    throw new Error(
      error.message || "Gagal mengaktifkan kontrak di server.",
    );
  }
}

export async function ambilRiwayatPemeriksaanCloud(
  klien: SupabaseClient,
  proyekId: string,
): Promise<PemeriksaanCloud[]> {
  const { data, error } = await klien
    .from("pemeriksaan")
    .select(
      "id, proyek_id, user_id, kontrak_id, dataset_id, sumber, status, temuan, dibuat",
    )
    .eq("proyek_id", proyekId)
    .order("dibuat", { ascending: false });

  if (error) {
    throw new Error("Gagal mengambil riwayat pemeriksaan dari server.");
  }
  return (data ?? []) as PemeriksaanCloud[];
}

export async function simpanPemeriksaanCloud(
  klien: SupabaseClient,
  input: {
    id?: string;
    proyekId: string;
    kontrakId: string;
    datasetId: string | null;
    status: "lolos" | "peringatan" | "ditolak";
    temuan: TemuanKontrak[];
  },
): Promise<PemeriksaanCloud> {
  const { data, error } = await klien
    .from("pemeriksaan")
    .insert({
      id: input.id ?? crypto.randomUUID(),
      proyek_id: input.proyekId,
      kontrak_id: input.kontrakId,
      dataset_id: input.datasetId,
      sumber: "web",
      status: input.status,
      temuan: sanitasiTemuanUntukSimpan(input.temuan),
    })
    .select(
      "id, proyek_id, user_id, kontrak_id, dataset_id, sumber, status, temuan, dibuat",
    )
    .single();

  if (error || !data) {
    throw new Error("Riwayat pemeriksaan gagal disimpan ke server.");
  }
  return data as PemeriksaanCloud;
}
