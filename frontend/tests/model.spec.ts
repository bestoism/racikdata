import { expect, test, type Page } from "@playwright/test";
import {
  bandingkanDuaEksperimen,
  buatPayloadEksperimenCloud,
  susunPenjelasanAturan,
} from "../src/lib/model/penjelasan";
import type { EksperimenRekaman } from "../src/lib/penyimpanan/indexeddb";

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  role: "authenticated",
  email: "akun-a@contoh.lokal",
  user_metadata: { user_name: "pengguna-a" },
  app_metadata: { provider: "github", providers: ["github"] },
  created_at: "2026-12-30T00:00:00.000Z",
};

function buatSesiPalsu() {
  return {
    access_token: `token-palsu-${USER_A.id}`,
    refresh_token: `refresh-palsu-${USER_A.id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: USER_A,
  };
}

async function pasangKonfigSupabaseUji(page: Page): Promise<void> {
  const sesi = buatSesiPalsu();
  await page.addInitScript((s) => {
    window.__RACIKDATA_UJI_SUPABASE__ = {
      url: "https://supabase-uji.invalid",
      kunci: "sb_publishable_uji_ci_tanpa_rahasia",
    };
    window.localStorage.setItem("racikdata-auth-token", JSON.stringify(s));
  }, sesi);
}

function buatContohEksperimen(
  patch?: Partial<EksperimenRekaman>,
): EksperimenRekaman {
  return {
    id: "11111111-1111-4111-8111-111111110001",
    pemilikId: "coba",
    proyekId: "uji",
    nama: "berhenti (klasifikasi)",
    tugas: "klasifikasi",
    target: "berhenti",
    datasetId: "ds-1",
    datasetVersi: 1,
    datasetNama: "pelanggan.csv",
    datasetSha256: "a".repeat(64),
    kontrakNama: "pelanggan",
    kontrakVersi: "1.0.0",
    kontrakStatus: "lolos",
    versiMesin: "0.1.6",
    hashMesin: "hash1",
    algoritma: ["logistic_regression"],
    konfigurasi: {
      split: "acak",
      porsi_uji: 0.2,
      lipatan: 5,
      buang: [],
      acak: 42,
    },
    kolomBocorDipakai: [],
    hasil: {
      tugas: "klasifikasi",
      peringatan: [],
      target: "berhenti",
      metrik: "f1_makro",
      papan: [
        { algoritma: "logistic_regression", rata_rata: 0.81, simpangan: 0.02 },
        { algoritma: "dasar", rata_rata: 0.35, simpangan: 0.0 },
      ],
      pemenang: "logistic_regression",
      uji: { f1_makro: 0.828, akurasi_seimbang: 0.828, akurasi: 0.829 },
      uji_dasar: { f1_makro: 0.346, akurasi_seimbang: 0.5, akurasi: 0.529 },
      baris: { latih: 960, uji: 240, target_kosong: 0 },
      fitur: ["kota", "paket", "lama_bulan"],
      konfigurasi: { split: "acak", porsi_uji: 0.2, lipatan: 5, acak: 42 },
      penting: [{ fitur: "lama_bulan", nilai: 0.22 }],
      kelas: ["tidak", "ya"],
      matriks: [
        [107, 20],
        [21, 92],
      ],
    },
    modelTersimpan: true,
    modelUkuranByte: 12_000,
    tersinkronCloud: false,
    dibuat: "2026-12-30T00:00:00.000Z",
    ...patch,
  };
}

test.describe("Tahap 5A: Latih model (F1 sampai F8 dan I1)", () => {
  test("unit I1, perbandingan eksperimen, dan sanitasi payload cloud (target pribadi & >50 kelas)", async () => {
    // 1. Pemenang dasar harus menyatakan belum ada model berguna
    const eksDasar = buatContohEksperimen();
    eksDasar.hasil.pemenang = "dasar";
    const penDasar = susunPenjelasanAturan(eksDasar.hasil);
    expect(penDasar.pemenangDasar).toBe(true);
    expect(penDasar.ringkasanUtama).toContain("Belum ada model yang berguna");

    // 2. Pengaruh fitur wajib menyebut bukan bukti sebab akibat & regresi MAE selalu positif
    const eksReg = buatContohEksperimen({
      tugas: "regresi",
      target: "biaya_ribu",
      hasil: {
        ...buatContohEksperimen().hasil,
        tugas: "regresi",
        target: "biaya_ribu",
        metrik: "mae",
        pemenang: "ridge",
        uji: { mae: -12.34, rmse: 15.0, r2: 0.7 },
        uji_dasar: { mae: -25.0, rmse: 30.0, r2: 0.0 },
      },
    });
    const penReg = susunPenjelasanAturan(eksReg.hasil);
    expect(penReg.ringkasanUtama).toContain("12,340");
    expect(penReg.ringkasanUtama).not.toContain("-12,340");
    expect(penReg.ringkasanUtama).toContain("satuan biaya_ribu");
    expect(penReg.butir.join(" ")).toContain("bukan bukti sebab akibat");

    // 3. Perbandingan: lipatan & versi mesin berbeda menandai tidak sebanding; beda fitur saja tetap sebanding + catat beda fitur
    const a = buatContohEksperimen({ id: "a" });
    const bBedaLipatan = buatContohEksperimen({
      id: "b1",
      konfigurasi: { ...a.konfigurasi, lipatan: 3 },
    });
    const cmpLip = bandingkanDuaEksperimen(a, bBedaLipatan);
    expect(cmpLip.sebandingCv).toBe(false);
    expect(cmpLip.alasanTidakSebanding.join(" ")).toContain("lipatan");

    const bBedaMesin = buatContohEksperimen({
      id: "b2",
      versiMesin: "0.1.5",
    });
    expect(bandingkanDuaEksperimen(a, bBedaMesin).sebandingUji).toBe(false);

    const bBedaFitur = buatContohEksperimen({
      id: "b3",
      hasil: { ...a.hasil, fitur: ["kota", "paket", "biaya_ribu"] },
    });
    const cmpFitur = bandingkanDuaEksperimen(a, bBedaFitur);
    expect(cmpFitur.sebandingUji).toBe(true);
    expect(cmpFitur.fiturHanyaDiA).toEqual(["lama_bulan"]);
    expect(cmpFitur.fiturHanyaDiB).toEqual(["biaya_ribu"]);

    // 4. Sanitasi payload: target pribadi (POLA_PRIBADI) dan >50 kelas tidak mengirim matriks
    const eksPribadi = buatContohEksperimen({ target: "no_hp" });
    eksPribadi.hasil.target = "no_hp";
    const payPribadi = buatPayloadEksperimenCloud({
      eksperimen: eksPribadi,
      proyekCloudId: "p1",
      datasetCloudId: "d1",
      kolomPribadiKontrak: new Set(),
    });
    expect(payPribadi.jalur_model).toBeNull();
    expect(payPribadi.hasil.kelas_disamarkan).toBe(true);
    expect(payPribadi.hasil.kelas).toBeUndefined();
    expect(payPribadi.hasil.matriks).toBeUndefined();

    const kelas51 = Array.from({ length: 51 }, (_, i) => `k${i}`);
    const eks51 = buatContohEksperimen();
    eks51.hasil.kelas = kelas51;
    eks51.hasil.matriks = kelas51.map(() => kelas51.map(() => 0));
    const pay51 = buatPayloadEksperimenCloud({
      eksperimen: eks51,
      proyekCloudId: "p1",
      datasetCloudId: "d1",
      kolomPribadiKontrak: new Set(),
    });
    expect(pay51.hasil.matriks).toBeUndefined();
    expect(pay51.hasil.matriks_terlalu_besar).toBe(true);
  });

  test("alur penuh pelanggan.csv: saran klasifikasi + 3 kolom keluar, F1 0,828 & dasar 0,346, alasan_berhenti bocor, batal <1d, regresi biaya_ribu, 390px, kontrak ditolak memblokir latih, dan dialog dampak hapus", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1320, height: 900 });

    // 1. Muat data contoh pelanggan.csv di mode coba
    await page.goto("/proyek/uji-t5/data");
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 180_000,
    });

    // 2. Buka Latih model -> pilih target berhenti -> cek saran tugas & 3 kolom disarankan keluar
    await page.goto("/proyek/uji-t5/model");
    await page.getByTestId("pilih-target-model").selectOption("berhenti");
    await expect(page.getByTestId("ringkasan-saran-tugas")).toContainText(
      "klasifikasi",
      { timeout: 120_000 },
    );

    await expect(page.getByTestId("fitur-cek-id_pelanggan")).not.toBeChecked();
    await expect(
      page.getByTestId("fitur-cek-tanggal_daftar"),
    ).not.toBeChecked();
    await expect(
      page.getByTestId("fitur-cek-alasan_berhenti"),
    ).not.toBeChecked();
    await expect(page.getByTestId("fitur-cek-lama_bulan")).toBeChecked();

    // 3. Latih semua 6 algoritma klasifikasi, 5 lipatan, porsi uji 20%
    await page.getByTestId("tombol-mulai-latih").click();
    await expect(page.getByTestId("hasil-pemenang-model")).toHaveText(
      "Logistic Regression",
      { timeout: 120_000 },
    );

    const f1Teks = (
      await page.getByTestId("skor-uji-utama").textContent()
    )?.replace(",", ".");
    const dasarTeks = (
      await page.getByTestId("skor-uji-dasar").textContent()
    )?.match(/Tebakan dasar:\s*([\d,]+)/)?.[1]?.replace(",", ".");
    expect(Math.abs(Number(f1Teks) - 0.828)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(Number(dasarTeks) - 0.346)).toBeLessThanOrEqual(0.01);

    // Model joblib tersimpan lokal di browser + penjelasan I1 tanpa menyebut sebab akibat
    await expect(page.getByTestId("info-model-lokal")).toContainText(
      "Tersimpan di browser ini",
    );
    await expect(page.getByTestId("panel-penjelasan-i1")).toContainText(
      "bukan bukti sebab akibat",
    );
    await expect(page.getByTestId("panel-matriks-kebingungan")).toBeVisible();

    // Cek responsif 390 px: tidak melebar keluar layar
    await page.setViewportSize({ width: 390, height: 844 });
    const lebarLayar = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(lebarLayar.scroll).toBeLessThanOrEqual(lebarLayar.client + 2);
    await page.setViewportSize({ width: 1320, height: 900 });

    // 4. Peringatan skor uji tidak lagi netral saat data sama dilatih ulang, plus memasukkan kembali alasan_berhenti memunculkan peringatan & konfirmasi bocor
    await expect(
      page.getByTestId("peringatan-uji-tidak-netral"),
    ).toBeVisible();
    await page.getByTestId("fitur-cek-alasan_berhenti").check();
    await expect(page.getByTestId("peringatan-kolom-bocor")).toContainText(
      "alasan_berhenti",
    );

    // Memasukkan kembali id_pelanggan (mirip_id) cukup peringatan, bukan konfirmasi wajib
    await page.getByTestId("fitur-cek-id_pelanggan").check();
    await expect(page.getByTestId("peringatan-mirip-id")).toContainText(
      "id_pelanggan",
    );
    await page.getByTestId("fitur-cek-id_pelanggan").uncheck();

    // Uji batal < 1 detik tanpa menyimpan eksperimen (pilih semua algoritma dengan konfirmasi bocor dulu)
    await page.getByTestId("tombol-mulai-latih").click();
    await expect(page.getByTestId("konfirmasi-kolom-bocor")).toContainText(
      "alasan_berhenti",
    );
    await page.getByTestId("tombol-konfirmasi-bocor").click();
    await expect(page.getByTestId("tombol-batal-latih")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("tombol-batal-latih").click();
    await expect(page.getByTestId("info-model")).toContainText("dibatalkan");
    const waktuBatalMs = Number(
      await page.getByTestId("waktu-batal-model").textContent(),
    );
    expect(waktuBatalMs).toBeLessThan(1000);
    // Riwayat masih 1 (latihan dibatalkan tidak disimpan)
    await expect(page.getByTestId("eksperimen-item-0")).toBeVisible();
    await expect(page.getByTestId("eksperimen-item-1")).toHaveCount(0);

    // 5. Latih regresi dengan target biaya_ribu sampai selesai (setelah batal, worker pulih dan membaca ulang data)
    await page.getByTestId("pilih-target-model").selectOption("biaya_ribu");
    await expect(page.getByTestId("ringkasan-saran-tugas")).toContainText(
      "regresi",
      { timeout: 120_000 },
    );
    // Pilih 2 algoritma cepat untuk verifikasi alur regresi penuh
    for (const alg of ["lasso", "knn", "svr", "decision_tree", "random_forest"]) {
      await page.getByTestId(`algoritma-cek-${alg}`).uncheck();
    }
    await page.getByTestId("tombol-mulai-latih").click();
    await expect(page.getByTestId("info-mae-regresi")).toContainText(
      "MAE memakai satuan biaya_ribu dan makin kecil makin baik",
      { timeout: 120_000 },
    );
    const maeTeks = (
      await page.getByTestId("skor-uji-utama").textContent()
    )?.trim();
    expect(maeTeks).not.toMatch(/^-/);

    // 6. Bandingkan dua eksperimen (berhenti vs biaya_ribu -> tidak bisa dibandingkan langsung)
    await expect(
      page.getByTestId("panel-bandingkan-eksperimen"),
    ).toBeVisible();
    await expect(
      page.getByTestId("peringatan-tidak-sebanding"),
    ).toContainText("target berbeda");

    // 7. Cek dialog dampak hapus versi data menyebut jumlah eksperimen & model di halaman Data
    await page.goto("/proyek/uji-t5/data");
    await page.getByTestId("tombol-hapus-versi-1").click();
    await expect(page.getByTestId("info-dampak-hapus-1")).toContainText(
      "2 eksperimen dan 2 model",
    );

    // 8. Gerbang kontrak: buat kontrak dengan lama_bulan min=50 -> Versi 1 ditolak -> tidak bisa dilatih!
    await page.goto("/proyek/uji-t5/kontrak");
    await page.getByTestId("tombol-usulkan-kontrak").click();
    await expect(page.getByTestId("editor-kontrak")).toBeVisible({
      timeout: 120_000,
    });
    await page.getByTestId("aturan-min-lama_bulan").fill("50");
    await page.getByTestId("tombol-buka-aktifkan").click();
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();
    await page.getByTestId("tombol-periksa-data-proyek").click();
    await expect(page.getByTestId("pita-status-badge")).toHaveText("Ditolak", {
      timeout: 120_000,
    });

    await page.goto("/proyek/uji-t5/model");
    await expect(page.getByTestId("gerbang-kontrak-model")).toHaveAttribute(
      "data-status-kontrak",
      "ditolak",
    );
    await expect(page.getByTestId("gerbang-kontrak-model")).toContainText(
      "tidak boleh dilatih",
    );
    await expect(page.getByTestId("tombol-mulai-latih")).toBeDisabled();
  });

  test("mode akun: target pribadi dari kontrak tidak mengirim kelas/matriks/baris di jaringan, dan gagal simpan metadata cloud retry tanpa kembaran", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await pasangKonfigSupabaseUji(page);

    const proyekId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5555";
    const datasetCloudId = "cccccccc-cccc-4ccc-8ccc-cccccccc5555";
    const payloadEksMasuk: Array<Record<string, unknown>> = [];
    const eksperimenDb: Array<Record<string, unknown>> = [];
    let gagalkanEksPertama = true;

    await page.route("**/auth/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/user")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(USER_A),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buatSesiPalsu()),
      });
    });

    await page.route("**/rest/v1/**", async (route) => {
      const req = route.request();
      const method = req.method();
      const url = new URL(req.url());
      const pathname = url.pathname;

      if (pathname.endsWith("/proyek")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: proyekId,
            user_id: USER_A.id,
            nama: "Proyek Model Akun",
            deskripsi: "",
            dibuat: "2026-12-30T00:00:00.000Z",
            diubah: "2026-12-30T00:00:00.000Z",
          }),
        });
      }

      if (pathname.endsWith("/kontrak")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: "dddddddd-dddd-4ddd-8ddd-dddddddd5555",
              proyek_id: proyekId,
              user_id: USER_A.id,
              nama: "pelanggan",
              versi: "1.0.0",
              status: "aktif",
              catatan: "Tandai berhenti sebagai data pribadi",
              dibuat: "2026-12-30T00:00:00.000Z",
              isi: {
                nama: "pelanggan",
                versi: "1.0.0",
                status: "aktif",
                tabel: { min_baris: 1 },
                kolom: [
                  {
                    nama: "berhenti",
                    tipe: "kategori",
                    wajib: true,
                    unik: false,
                    data_pribadi: true,
                    tingkat: "tolak",
                  },
                ],
              },
            },
          ]),
        });
      }

      if (pathname.endsWith("/dataset")) {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([]),
          });
        }
        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify({
              id: datasetCloudId,
              user_id: USER_A.id,
              dibuat: new Date().toISOString(),
              ...body,
            }),
          });
        }
      }

      if (pathname.endsWith("/eksperimen")) {
        if (method === "GET") {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(eksperimenDb),
          });
        }
        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadEksMasuk.push(body);
          if (gagalkanEksPertama) {
            gagalkanEksPertama = false;
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ message: "Simulasi gagal simpan eksperimen" }),
            });
          }
          const idx = eksperimenDb.findIndex((e) => e.id === body.id);
          const baris = {
            user_id: USER_A.id,
            dibuat: new Date().toISOString(),
            ...body,
          };
          if (idx >= 0) {
            eksperimenDb[idx] = baris;
          } else {
            eksperimenDb.push(baris);
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(baris),
          });
        }
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    // 1. Muat pelanggan.csv di proyek akun
    await page.goto(`/proyek/${proyekId}/data`);
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 180_000,
    });

    // 2. Latih target berhenti (ditandai data_pribadi di kontrak) dengan 1 algoritma cepat
    await page.goto(`/proyek/${proyekId}/model`);
    await page.getByTestId("pilih-target-model").selectOption("berhenti");
    await expect(page.getByTestId("ringkasan-saran-tugas")).toContainText(
      "klasifikasi",
      { timeout: 120_000 },
    );
    for (const alg of ["knn", "naive_bayes", "svm", "decision_tree", "random_forest"]) {
      await page.getByTestId(`algoritma-cek-${alg}`).uncheck();
    }
    await page.getByTestId("input-lipatan").fill("2");

    await page.getByTestId("tombol-mulai-latih").click();
    await expect(
      page.getByTestId("peringatan-eksperimen-cloud-gagal"),
    ).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("hasil-pemenang-model")).toHaveText(
      "Logistic Regression",
    );

    // 3. Retry kirim metadata -> UUID sama (tanpa kembaran) & kelas/matriks/isi baris tidak terkirim
    await page.getByTestId("tombol-ulangi-eksperimen-cloud-0").click();
    await expect(page.getByTestId("info-model")).toContainText(
      "tanpa membuat kembaran",
    );

    expect(payloadEksMasuk.length).toBe(2);
    expect(payloadEksMasuk[0].id).toBe(payloadEksMasuk[1].id);
    expect(payloadEksMasuk[1].jalur_model).toBeNull();
    expect(payloadEksMasuk[1].dataset_id).toBe(datasetCloudId);

    const teksPermintaan = JSON.stringify(payloadEksMasuk[1]);
    expect(teksPermintaan).toContain('"kelas_disamarkan":true');
    expect(teksPermintaan).not.toContain('"kelas"');
    expect(teksPermintaan).not.toContain('"matriks"');
    expect(teksPermintaan).not.toContain("P00000");
    expect(teksPermintaan).not.toContain("Bandung");
    expect(teksPermintaan).not.toContain('"tidak"');
    expect(teksPermintaan).not.toContain('"ya"');
  });
});
