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
        versiMesin: "0.1.1",
        hashMesin: "uji_rls_hash",
      });

      const buatDataset = await klienA
        .from("dataset")
        .insert(payloadDataset)
        .select("id, proyek_id, user_id")
        .single();
      expect(buatDataset.error).toBeNull();
      expect(buatDataset.data?.proyek_id).toBe(idProyekA);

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
