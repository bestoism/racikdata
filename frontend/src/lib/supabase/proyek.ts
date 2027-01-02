import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GalatPenyimpanan,
  PEMILIK_COBA,
  ambilCheckpointMigrasi,
  daftarVersi,
  hapusCheckpointMigrasi,
  hapusSemuaVersiProyek,
  simpanCheckpointMigrasi,
  simpanVersiBaru,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import {
  buatPayloadDatasetMetadata,
  buatProfilCloudAman,
  type PayloadDatasetCloud,
  type ProfilCloudAman,
} from "@/lib/supabase/sanitasi";
import type { TipeKolom } from "@/lib/mesin/tipe";

export interface ProyekCloud {
  id: string;
  user_id: string;
  nama: string;
  deskripsi: string;
  dibuat: string;
  diubah: string;
}

export interface DatasetCloud {
  id: string;
  proyek_id: string;
  user_id: string;
  nama: string;
  versi: number;
  induk_id: string | null;
  sidik_sha256: string;
  baris: number;
  kolom: number;
  profil: ProfilCloudAman;
  jalur_storage: string | null;
  dibuat: string;
}

export async function ambilDaftarProyek(
  klien: SupabaseClient,
): Promise<ProyekCloud[]> {
  const { data, error } = await klien
    .from("proyek")
    .select("id, user_id, nama, deskripsi, dibuat, diubah")
    .order("diubah", { ascending: false });

  if (error) {
    throw new Error("Gagal mengambil daftar proyek. Coba muat ulang halaman.");
  }
  return (data ?? []) as ProyekCloud[];
}

export async function ambilProyekById(
  klien: SupabaseClient,
  proyekId: string,
): Promise<ProyekCloud | null> {
  const { data, error } = await klien
    .from("proyek")
    .select("id, user_id, nama, deskripsi, dibuat, diubah")
    .eq("id", proyekId)
    .maybeSingle();

  if (error) {
    throw new Error("Gagal memeriksa proyek. Coba lagi.");
  }
  return (data as ProyekCloud | null) ?? null;
}

export async function buatProyekCloud(
  klien: SupabaseClient,
  input: { id?: string; nama: string; deskripsi?: string },
): Promise<ProyekCloud> {
  const nama = input.nama.trim();
  const deskripsi = (input.deskripsi ?? "").trim();

  if (nama.length < 1 || nama.length > 80) {
    throw new Error("Nama proyek harus berisi 1 sampai 80 karakter.");
  }
  if (deskripsi.length > 500) {
    throw new Error("Deskripsi proyek maksimal 500 karakter.");
  }

  const idBaru = input.id ?? crypto.randomUUID();
  const { data, error } = await klien
    .from("proyek")
    .insert({ id: idBaru, nama, deskripsi })
    .select("id, user_id, nama, deskripsi, dibuat, diubah")
    .single();

  if (error || !data) {
    throw new Error("Gagal membuat proyek. Coba lagi.");
  }
  return data as ProyekCloud;
}

export async function ubahProyekCloud(
  klien: SupabaseClient,
  proyekId: string,
  input: { nama: string; deskripsi?: string },
): Promise<ProyekCloud> {
  const nama = input.nama.trim();
  const deskripsi = (input.deskripsi ?? "").trim();

  if (nama.length < 1 || nama.length > 80) {
    throw new Error("Nama proyek harus berisi 1 sampai 80 karakter.");
  }
  if (deskripsi.length > 500) {
    throw new Error("Deskripsi proyek maksimal 500 karakter.");
  }

  const { data, error } = await klien
    .from("proyek")
    .update({ nama, deskripsi })
    .eq("id", proyekId)
    .select("id, user_id, nama, deskripsi, dibuat, diubah")
    .single();

  if (error || !data) {
    throw new Error("Gagal mengubah proyek. Coba lagi.");
  }
  return data as ProyekCloud;
}

export interface HasilHapusProyek {
  cloudTerhapus: boolean;
  lokalTerhapus: boolean;
  galatLokal?: string;
}

export async function hapusProyekCloudLaluLokal(
  klien: SupabaseClient,
  userId: string,
  proyekId: string,
): Promise<HasilHapusProyek> {
  // 1. Hapus metadata di Supabase lebih dulu. Jika gagal, data lokal tetap ada.
  const { error } = await klien.from("proyek").delete().eq("id", proyekId);
  if (error) {
    throw new Error(
      "Gagal menghapus proyek di server. Data lokal di browser ini tidak dihapus.",
    );
  }

  // 2. Setelah server berhasil, hapus data lokal di IndexedDB.
  try {
    await hapusSemuaVersiProyek(userId, proyekId);
    return { cloudTerhapus: true, lokalTerhapus: true };
  } catch (err) {
    const pesan =
      err instanceof GalatPenyimpanan
        ? err.message
        : "Gagal menghapus data lokal di browser.";
    return {
      cloudTerhapus: true,
      lokalTerhapus: false,
      galatLokal: pesan,
    };
  }
}

export async function ambilDatasetProyekCloud(
  klien: SupabaseClient,
  proyekId: string,
): Promise<DatasetCloud[]> {
  const { data, error } = await klien
    .from("dataset")
    .select(
      "id, proyek_id, user_id, nama, versi, induk_id, sidik_sha256, baris, kolom, profil, jalur_storage, dibuat",
    )
    .eq("proyek_id", proyekId)
    .order("versi", { ascending: true });

  if (error) {
    throw new Error("Gagal mengambil daftar metadata data dari server.");
  }
  return (data ?? []) as DatasetCloud[];
}

export async function simpanMetadataDatasetCloud(
  klien: SupabaseClient,
  payload: PayloadDatasetCloud,
): Promise<DatasetCloud> {
  const { data, error } = await klien
    .from("dataset")
    .insert(payload)
    .select(
      "id, proyek_id, user_id, nama, versi, induk_id, sidik_sha256, baris, kolom, profil, jalur_storage, dibuat",
    )
    .single();

  if (error || !data) {
    throw new Error("Gagal menyimpan metadata data ke server.");
  }
  return data as DatasetCloud;
}

export async function perbaruiKoreksiTipeCloud(
  klien: SupabaseClient,
  datasetId: string,
  versi: VersiDataset,
  koreksiBaru: Partial<Record<string, TipeKolom>>,
): Promise<void> {
  const profilAman = buatProfilCloudAman({
    profil: versi.profil,
    desimal: versi.desimal,
    asal: versi.asal,
    koreksiTipe: koreksiBaru,
    versiMesin: versi.versiMesin,
    hashMesin: versi.hashMesin ?? "",
  });

  const { error } = await klien
    .from("dataset")
    .update({ profil: profilAman })
    .eq("id", datasetId);

  if (error) {
    throw new Error("Gagal menyinkronkan koreksi tipe ke server.");
  }
}

export async function pindahkanModeCobaKeAkun(
  klien: SupabaseClient,
  userId: string,
  input: {
    sumberProyekId: string;
    namaProyek: string;
    deskripsi?: string;
  },
): Promise<{ proyek: ProyekCloud; jumlahDataset: number }> {
  const versiCoba = await daftarVersi(PEMILIK_COBA, input.sumberProyekId);
  if (versiCoba.length === 0) {
    throw new Error("Tidak ada data mode coba yang perlu dipindahkan.");
  }

  const nama = input.namaProyek.trim();
  const deskripsi = (input.deskripsi ?? "").trim();
  if (nama.length < 1 || nama.length > 80) {
    throw new Error("Nama proyek harus berisi 1 sampai 80 karakter.");
  }

  // 1. Ambil atau buat checkpoint lokal dengan UUID sebelum mengirim ke server.
  let checkpoint = await ambilCheckpointMigrasi(userId, input.sumberProyekId);
  if (!checkpoint) {
    checkpoint = {
      id: `${userId}::${input.sumberProyekId}`,
      userId,
      sumberProyekId: input.sumberProyekId,
      proyekCloudId: crypto.randomUUID(),
      namaProyek: nama,
      deskripsi,
      dibuatPada: new Date().toISOString(),
    };
    await simpanCheckpointMigrasi(checkpoint);
  }

  // 2. Pastikan proyek dengan ID checkpoint ada di Supabase tanpa membuat proyek ganda.
  let proyek = await ambilProyekById(klien, checkpoint.proyekCloudId);
  if (!proyek) {
    const { data, error } = await klien
      .from("proyek")
      .upsert(
        {
          id: checkpoint.proyekCloudId,
          nama: checkpoint.namaProyek,
          deskripsi: checkpoint.deskripsi,
        },
        { onConflict: "id" },
      )
      .select("id, user_id, nama, deskripsi, dibuat, diubah")
      .single();

    if (error || !data) {
      throw new Error(
        "Gagal membuat proyek di server. Data mode coba di browser ini tetap aman dan bisa dicoba ulang.",
      );
    }
    proyek = data as ProyekCloud;
  }

  // 3. Sinkronkan setiap versi metadata dan salin byte lokal ke ruang pemilik akun.
  const sudahDiCloud = await ambilDatasetProyekCloud(klien, proyek.id);
  const sudahDiLokalAkun = await daftarVersi(userId, proyek.id);

  let indukCloudId: string | null = null;
  for (const v of versiCoba) {
    let catatanCloud = sudahDiCloud.find(
      (d) => d.versi === v.nomor && d.nama === v.namaFile,
    );

    if (!catatanCloud) {
      const payload = buatPayloadDatasetMetadata({
        proyekId: proyek.id,
        namaFile: v.namaFile,
        versi: v.nomor,
        indukId: indukCloudId,
        sha256: v.sha256,
        profil: v.profil,
        desimal: v.desimal,
        asal: v.asal,
        koreksiTipe: v.koreksiTipe,
        versiMesin: v.versiMesin,
        hashMesin: v.hashMesin ?? "",
      });
      catatanCloud = await simpanMetadataDatasetCloud(klien, payload);
    }

    indukCloudId = catatanCloud.id;

    const sudahAdaLokal = sudahDiLokalAkun.some(
      (l) =>
        l.nomor === v.nomor &&
        l.sha256 === v.sha256 &&
        l.desimal === v.desimal,
    );
    if (!sudahAdaLokal) {
      await simpanVersiBaru({
        pemilikId: userId,
        proyekId: proyek.id,
        nomorTetap: v.nomor,
        namaFile: v.namaFile,
        desimal: v.desimal,
        asal: v.asal,
        waktuDibuat: v.waktuDibuat,
        sha256: v.sha256,
        versiMesin: v.versiMesin,
        hashMesin: v.hashMesin ?? "",
        datasetCloudId: catatanCloud.id,
        bytes: v.bytes,
        profil: v.profil,
        pratinjau: v.pratinjau,
        koreksiTipe: v.koreksiTipe,
      });
    }
  }

  // 4. Hanya setelah seluruh langkah berhasil: bersihkan checkpoint dan salinan di ruang coba.
  await hapusCheckpointMigrasi(userId, input.sumberProyekId);
  await hapusSemuaVersiProyek(PEMILIK_COBA, input.sumberProyekId);

  return { proyek, jumlahDataset: versiCoba.length };
}
