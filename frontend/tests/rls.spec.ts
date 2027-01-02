import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { buatPayloadDatasetMetadata } from "../src/lib/supabase/sanitasi";

function muatEnvTesJikaAda(): void {
  const akarFrontend = path.resolve(__dirname, "..");
  for (const nama of [".env.local", ".env.test.local"]) {
    const jalur = path.join(akarFrontend, nama);
    if (fs.existsSync(jalur)) {
      process.loadEnvFile(jalur);
    }
  }
}

muatEnvTesJikaAda();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
const UJI_A_EMAIL = process.env.UJI_A_EMAIL?.trim() ?? "";
const UJI_A_SANDI = process.env.UJI_A_SANDI?.trim() ?? "";
const UJI_B_EMAIL = process.env.UJI_B_EMAIL?.trim() ?? "";
const UJI_B_SANDI = process.env.UJI_B_SANDI?.trim() ?? "";

const semuaVariabelSiap =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_KEY) &&
  !SUPABASE_URL.includes("GANTI") &&
  !SUPABASE_KEY.includes("GANTI") &&
  Boolean(UJI_A_EMAIL) &&
  Boolean(UJI_A_SANDI) &&
  Boolean(UJI_B_EMAIL) &&
  Boolean(UJI_B_SANDI);

test.describe("RLS Supabase dua akun", () => {
  test("akun B tidak bisa membaca, mengubah, menghapus, atau menempelkan data ke proyek akun A", async () => {
    test.skip(
      !semuaVariabelSiap,
      "Dilewati karena variabel uji Supabase (NEXT_PUBLIC_SUPABASE_*, UJI_A_*, UJI_B_*) tidak tersedia di lingkungan ini.",
    );

    const klienA = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const klienB = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const loginA = await klienA.auth.signInWithPassword({
      email: UJI_A_EMAIL,
      password: UJI_A_SANDI,
    });
    expect(loginA.error, "Login akun uji A harus berhasil").toBeNull();
    const userA = loginA.data.user;
    expect(userA).not.toBeNull();

    const loginB = await klienB.auth.signInWithPassword({
      email: UJI_B_EMAIL,
      password: UJI_B_SANDI,
    });
    expect(loginB.error, "Login akun uji B harus berhasil").toBeNull();
    const userB = loginB.data.user;
    expect(userB).not.toBeNull();
    expect(userA!.id).not.toBe(userB!.id);

    const idProyekA = crypto.randomUUID();
    const namaAsli = `[UJI-RLS] Proyek A ${idProyekA.slice(0, 8)}`;

    try {
      // 1. Akun A membuat proyek dan metadata dataset (hanya field allowlist)
      const buatProyek = await klienA
        .from("proyek")
        .insert({ id: idProyekA, nama: namaAsli, deskripsi: "Uji RLS otomatis" })
        .select("id, user_id, nama")
        .single();
      expect(buatProyek.error).toBeNull();
      expect(buatProyek.data?.id).toBe(idProyekA);
      expect(buatProyek.data?.user_id).toBe(userA!.id);

      const payloadDataset = buatPayloadDatasetMetadata({
        proyekId: idProyekA,
        namaFile: "uji_rls.csv",
        versi: 1,
        indukId: null,
        sha256: "d".repeat(64),
        profil: {
          baris: 10,
          jumlah_kolom: 2,
          duplikat: 0,
          kolom: [
            {
              nama: "kolom_angka",
              tipe: "bilangan_bulat",
              kosong: 0,
              kosong_persen: 0,
              unik: 10,
              min: 1,
              maks: 10,
              rata_rata: 5.5,
              median: 5.5,
              pencilan: 0,
            },
            {
              nama: "kolom_teks",
              tipe: "kategori",
              kosong: 0,
              kosong_persen: 0,
              unik: 2,
              teratas: { contoh: 10 },
            },
          ],
        },
        desimal: ".",
        asal: "unggah",
        koreksiTipe: {},
        versiMesin: "0.1.6",
        hashMesin: "uji_rls_hash",
      });

      const buatDataset = await klienA
        .from("dataset")
        .insert(payloadDataset)
        .select("id, proyek_id, user_id")
        .single();
      expect(buatDataset.error).toBeNull();
      expect(buatDataset.data?.proyek_id).toBe(idProyekA);
      const idDatasetA = buatDataset.data!.id;

      // 1a. Akun A membuat versi turunan hasil bersihkan (induk_id + resep) -> menghapus versi induk wajib ditolak FK
      const payloadDatasetV2 = buatPayloadDatasetMetadata({
        proyekId: idProyekA,
        namaFile: "uji_rls.csv",
        versi: 2,
        indukId: idDatasetA,
        sha256: "e".repeat(64),
        profil: {
          baris: 9,
          jumlah_kolom: 2,
          duplikat: 0,
          kolom: [
            {
              nama: "kolom_angka",
              tipe: "bilangan_bulat",
              kosong: 0,
              kosong_persen: 0,
              unik: 9,
              pencilan: 0,
            },
            {
              nama: "kolom_teks",
              tipe: "kategori",
              kosong: 0,
              kosong_persen: 0,
              unik: 2,
            },
          ],
        },
        desimal: ".",
        asal: "bersihkan",
        koreksiTipe: {},
        versiMesin: "0.1.6",
        hashMesin: "uji_rls_hash",
        resep: [{ jenis: "rapikan_spasi", kolom: null }],
      });
      const buatDatasetV2 = await klienA
        .from("dataset")
        .insert(payloadDatasetV2)
        .select("id, induk_id, resep")
        .single();
      expect(buatDatasetV2.error).toBeNull();
      expect(buatDatasetV2.data?.induk_id).toBe(idDatasetA);

      // Menghapus versi induk yang masih punya turunan harus ditolak foreign key
      const hapusIndukDitolak = await klienA
        .from("dataset")
        .delete()
        .eq("id", idDatasetA);
      expect(hapusIndukDitolak.error).not.toBeNull();

      // 1b. Akun A membuat draf kontrak 1.0.0, mengaktifkannya lewat aktifkan_kontrak, lalu cek trigger jaga_kontrak
      const isiKontrak1 = {
        nama: "pelanggan_rls",
        versi: "1.0.0",
        status: "draf",
        tabel: { min_baris: 1 },
        kolom: [
          {
            nama: "kolom_angka",
            tipe: "bilangan_bulat",
            wajib: true,
            unik: false,
            min: 1,
            maks: 100,
            data_pribadi: false,
            tingkat: "tolak",
          },
        ],
      };

      const buatKontrak1 = await klienA
        .from("kontrak")
        .insert({
          proyek_id: idProyekA,
          nama: "pelanggan_rls",
          versi: "1.0.0",
          status: "draf",
          isi: isiKontrak1,
          catatan: "Draf pertama",
        })
        .select("id, status")
        .single();
      expect(buatKontrak1.error).toBeNull();
      const idKontrak1 = buatKontrak1.data!.id;

      // Akun B tidak bisa memanggil aktifkan_kontrak untuk kontrak milik Akun A
      const aktifkanOlehB = await klienB.rpc("aktifkan_kontrak", {
        p_id: idKontrak1,
      });
      expect(aktifkanOlehB.error).not.toBeNull();

      // Akun A mengaktifkan kontrak 1.0.0 lewat RPC aktifkan_kontrak
      const aktifkan1 = await klienA.rpc("aktifkan_kontrak", {
        p_id: idKontrak1,
      });
      expect(aktifkan1.error).toBeNull();

      const cekKontrak1 = await klienA
        .from("kontrak")
        .select("status")
        .eq("id", idKontrak1)
        .single();
      expect(cekKontrak1.data?.status).toBe("aktif");

      // Trigger jaga_kontrak menolak pengubahan isi pada kontrak aktif
      const ubahKontrakAktifA = await klienA
        .from("kontrak")
        .update({ isi: { ...isiKontrak1, tabel: { min_baris: 99 } } })
        .eq("id", idKontrak1);
      expect(ubahKontrakAktifA.error).not.toBeNull();

      // Akun A membuat draf 2.0.0 dan mengaktifkannya -> 1.0.0 otomatis jadi usang
      const buatKontrak2 = await klienA
        .from("kontrak")
        .insert({
          proyek_id: idProyekA,
          nama: "pelanggan_rls",
          versi: "2.0.0",
          status: "draf",
          isi: { ...isiKontrak1, versi: "2.0.0", tabel: { min_baris: 5 } },
          catatan: "Versi kedua",
        })
        .select("id")
        .single();
      expect(buatKontrak2.error).toBeNull();
      const idKontrak2 = buatKontrak2.data!.id;

      const aktifkan2 = await klienA.rpc("aktifkan_kontrak", {
        p_id: idKontrak2,
      });
      expect(aktifkan2.error).toBeNull();

      const cekStatus1Dan2 = await klienA
        .from("kontrak")
        .select("id, versi, status")
        .eq("proyek_id", idProyekA)
        .order("versi", { ascending: true });
      expect(cekStatus1Dan2.error).toBeNull();
      expect(cekStatus1Dan2.data?.map((k) => [k.versi, k.status])).toEqual([
        ["1.0.0", "usang"],
        ["2.0.0", "aktif"],
      ]);

      // 1c. Akun A menyimpan pemeriksaan untuk dataset dan untuk File baru (dataset_id null)
      const periksaDs = await klienA
        .from("pemeriksaan")
        .insert({
          proyek_id: idProyekA,
          kontrak_id: idKontrak2,
          dataset_id: idDatasetA,
          sumber: "web",
          status: "lolos",
          temuan: [],
        })
        .select("id, dataset_id")
        .single();
      expect(periksaDs.error).toBeNull();
      expect(periksaDs.data?.dataset_id).toBe(idDatasetA);

      const periksaFileBaru = await klienA
        .from("pemeriksaan")
        .insert({
          proyek_id: idProyekA,
          kontrak_id: idKontrak2,
          dataset_id: null,
          sumber: "web",
          status: "ditolak",
          temuan: [
            {
              kolom: "kolom_angka",
              aturan: "min",
              tingkat: "tolak",
              jumlah: 1,
              contoh_baris: [9],
              pesan: "Ada 1 angka di bawah batas minimal.",
            },
          ],
        })
        .select("id, dataset_id")
        .single();
      expect(periksaFileBaru.error).toBeNull();
      expect(periksaFileBaru.data?.dataset_id).toBeNull();

      // 1d. Akun A membuat eksperimen pada proyek A & dataset A
      const buatEksperimenA = await klienA
        .from("eksperimen")
        .insert({
          proyek_id: idProyekA,
          dataset_id: idDatasetA,
          nama: "uji_rls_eksperimen",
          tugas: "klasifikasi",
          konfigurasi: { split: "acak", porsi_uji: 0.2, lipatan: 5 },
          hasil: { pemenang: "logistic_regression", uji: { f1_makro: 0.8 } },
          versi_mesin: "0.1.6",
          jalur_model: null,
        })
        .select("id, proyek_id, dataset_id")
        .single();
      expect(buatEksperimenA.error).toBeNull();
      const idEksperimenA = buatEksperimenA.data!.id;

      // 2. Akun B tidak bisa membaca proyek A atau dataset A
      const bacaProyekB = await klienB
        .from("proyek")
        .select("id, nama")
        .eq("id", idProyekA);
      expect(bacaProyekB.error).toBeNull();
      expect(bacaProyekB.data).toEqual([]);

      const bacaDatasetB = await klienB
        .from("dataset")
        .select("id, nama")
        .eq("proyek_id", idProyekA);
      expect(bacaDatasetB.error).toBeNull();
      expect(bacaDatasetB.data).toEqual([]);

      const bacaKontrakB = await klienB
        .from("kontrak")
        .select("id, nama")
        .eq("proyek_id", idProyekA);
      expect(bacaKontrakB.error).toBeNull();
      expect(bacaKontrakB.data).toEqual([]);

      const bacaPemeriksaanB = await klienB
        .from("pemeriksaan")
        .select("id, status")
        .eq("proyek_id", idProyekA);
      expect(bacaPemeriksaanB.error).toBeNull();
      expect(bacaPemeriksaanB.data).toEqual([]);

      const bacaEksperimenB = await klienB
        .from("eksperimen")
        .select("id, nama")
        .eq("proyek_id", idProyekA);
      expect(bacaEksperimenB.error).toBeNull();
      expect(bacaEksperimenB.data).toEqual([]);

      // 3. Akun B tidak bisa mengubah nama proyek A
      const ubahProyekB = await klienB
        .from("proyek")
        .update({ nama: "Dibajak B" })
        .eq("id", idProyekA)
        .select("id");
      expect(ubahProyekB.data ?? []).toEqual([]);

      const cekNamaA = await klienA
        .from("proyek")
        .select("nama")
        .eq("id", idProyekA)
        .single();
      expect(cekNamaA.data?.nama).toBe(namaAsli);

      // 4. Akun B tidak bisa menghapus proyek A
      const hapusProyekB = await klienB
        .from("proyek")
        .delete()
        .eq("id", idProyekA)
        .select("id");
      expect(hapusProyekB.data ?? []).toEqual([]);

      const masihAdaA = await klienA
        .from("proyek")
        .select("id")
        .eq("id", idProyekA)
        .single();
      expect(masihAdaA.data?.id).toBe(idProyekA);

      // 5. Akun B tidak bisa menempelkan dataset atau kontrak ke proyek A
      const tempelDatasetB = await klienB.from("dataset").insert({
        ...payloadDataset,
        nama: "tempel_b.csv",
        versi: 2,
      });
      expect(tempelDatasetB.error).not.toBeNull();

      const tempelKontrakB = await klienB.from("kontrak").insert({
        proyek_id: idProyekA,
        nama: "kontrak_b",
        versi: "1.0.0",
        status: "draf",
        isi: { kolom: [] },
      });
      expect(tempelKontrakB.error).not.toBeNull();

      const tempelPemeriksaanB = await klienB.from("pemeriksaan").insert({
        proyek_id: idProyekA,
        kontrak_id: idKontrak2,
        dataset_id: null,
        sumber: "web",
        status: "lolos",
        temuan: [],
      });
      expect(tempelPemeriksaanB.error).not.toBeNull();

      // Akun B tidak bisa mengubah atau menghapus kontrak & pemeriksaan milik Akun A
      const ubahKontrakB = await klienB
        .from("kontrak")
        .update({ catatan: "Dibajak B" })
        .eq("id", idKontrak2)
        .select("id");
      expect(ubahKontrakB.data ?? []).toEqual([]);

      const hapusKontrakB = await klienB
        .from("kontrak")
        .delete()
        .eq("id", idKontrak2)
        .select("id");
      expect(hapusKontrakB.data ?? []).toEqual([]);

      const hapusPemeriksaanB = await klienB
        .from("pemeriksaan")
        .delete()
        .eq("id", periksaDs.data!.id)
        .select("id");
      expect(hapusPemeriksaanB.data ?? []).toEqual([]);

      // Akun B tidak bisa menempelkan, mengubah, atau menghapus eksperimen milik Akun A
      const tempelEksperimenB = await klienB.from("eksperimen").insert({
        proyek_id: idProyekA,
        dataset_id: idDatasetA,
        nama: "tempel_eks_b",
        tugas: "klasifikasi",
        konfigurasi: {},
        hasil: {},
        versi_mesin: "0.1.6",
        jalur_model: null,
      });
      expect(tempelEksperimenB.error).not.toBeNull();

      const ubahEksperimenB = await klienB
        .from("eksperimen")
        .update({ nama: "Dibajak B" })
        .eq("id", idEksperimenA)
        .select("id");
      expect(ubahEksperimenB.data ?? []).toEqual([]);

      const hapusEksperimenB = await klienB
        .from("eksperimen")
        .delete()
        .eq("id", idEksperimenA)
        .select("id");
      expect(hapusEksperimenB.data ?? []).toEqual([]);

      // 6. Akun A bisa mengubah nama proyek miliknya sendiri
      const namaBaru = `[UJI-RLS] Proyek A Diubah ${idProyekA.slice(0, 8)}`;
      const ubahA = await klienA
        .from("proyek")
        .update({ nama: namaBaru })
        .eq("id", idProyekA)
        .select("nama")
        .single();
      expect(ubahA.error).toBeNull();
      expect(ubahA.data?.nama).toBe(namaBaru);
    } finally {
      // Hapus hanya proyek uji yang dibuat oleh tes ini (cascade ke dataset-nya).
      await klienA.from("proyek").delete().eq("id", idProyekA);
      await klienA.auth.signOut({ scope: "local" });
      await klienB.auth.signOut({ scope: "local" });
    }
  });
});
