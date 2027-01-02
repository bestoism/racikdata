import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { KontrakData } from "../src/lib/mesin/tipe";
import type {
  EksperimenRekaman,
  KontrakRekaman,
  ModelLokalRekaman,
  VersiDataset,
} from "../src/lib/penyimpanan/indexeddb";
import {
  ambilDesimalEksperimen,
  buatInfoKartuModel,
  buatKontrakSatuBaris,
  cariKontrakEksperimen,
  hitungNilaiBawaanAngka,
  namaFileDataUntukPaket,
  parseInputAngkaForm,
  verifikasiSha256Model,
} from "../src/lib/prediksi/bantu";
import {
  ambilHasilPrediksiMemori,
  hapusHasilPrediksiMemori,
  simpanHasilPrediksiMemori,
} from "../src/lib/prediksi/memori";

const AKAR_REPO = path.resolve(__dirname, "..", "..");
const JALUR_PELANGGAN_CSV = path.join(AKAR_REPO, "contoh-data", "pelanggan.csv");
const JALUR_PELANGGAN_BERMASALAH_CSV = path.join(
  AKAR_REPO,
  "contoh-data",
  "pelanggan_baru_bermasalah.csv",
);

function temukanPythonDesktop(): string {
  const dariEnv =
    process.env.RACIKDATA_PYTHON?.trim() || process.env.PYTHON?.trim();
  if (dariEnv) {
    return dariEnv;
  }

  if (process.platform === "win32") {
    const venvWin = path.join(AKAR_REPO, ".venv", "Scripts", "python.exe");
    if (fs.existsSync(venvWin)) {
      return venvWin;
    }
    return "python";
  }

  const venvUnix = path.join(AKAR_REPO, ".venv", "bin", "python");
  if (fs.existsSync(venvUnix)) {
    return venvUnix;
  }
  return "python3";
}

function bacaKolomPrediksiCsv(isiCsv: string): string[] {
  const tanpaBom = isiCsv.replace(/^\uFEFF/, "").trim();
  const baris = tanpaBom.split(/\r?\n/);
  expect(baris.length).toBeGreaterThan(1);
  const kepala = baris[0].split(",");
  const idxPred = kepala.indexOf("prediksi");
  expect(idxPred).toBeGreaterThanOrEqual(0);
  return baris.slice(1).map((b) => {
    const kolom = b.split(",");
    return (kolom[idxPred] ?? "").replace(/^"|"$/g, "").trim();
  });
}

async function pasangKonfigSupabasePalsu(
  page: Page,
  user: Record<string, unknown>,
) {
  const sesi = {
    access_token: "token-uji-prediksi",
    refresh_token: "refresh-uji-prediksi",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  await page.addInitScript((s) => {
    (
      window as unknown as {
        __RACIKDATA_UJI_SUPABASE__?: {
          url: string;
          kunci: string;
        };
      }
    ).__RACIKDATA_UJI_SUPABASE__ = {
      url: "https://supabase-uji.invalid",
      kunci: "sb_publishable_uji_prediksi_000000",
    };
    window.localStorage.setItem("racikdata-auth-token", JSON.stringify(s));
  }, sesi);
}

function buatKontrakContoh(): KontrakData {
  return {
    nama: "pelanggan",
    versi: "1.0.0",
    status: "aktif",
    tabel: { min_baris: 10 },
    kolom: [
      {
        nama: "id_pelanggan",
        tipe: "teks",
        wajib: true,
        unik: true,
        data_pribadi: false,
        tingkat: "tolak",
      },
      {
        nama: "lama_bulan",
        tipe: "bilangan_bulat",
        wajib: true,
        unik: false,
        data_pribadi: false,
        tingkat: "tolak",
        min: 1,
        maks: 120,
      },
      {
        nama: "biaya_ribu",
        tipe: "desimal",
        wajib: false,
        unik: false,
        data_pribadi: false,
        tingkat: "tolak",
      },
      {
        nama: "paket",
        tipe: "kategori",
        wajib: true,
        unik: false,
        data_pribadi: false,
        tingkat: "tolak",
        nilai_sah: ["dasar", "standar", "lengkap"],
      },
    ],
  };
}

test.describe("Tahap 5B: Pembantu Prediksi dan Memori", () => {
  test("pembulatan bilangan_bulat, parse koma/kosong, lookup kontrak lama, versi kartu, SHA-256, dan memori", async () => {
    const kontrak = buatKontrakContoh();

    // Penyesuaian #2: nilai tengah 24,5 dibulatkan ke 25 untuk bilangan_bulat
    expect(
      hitungNilaiBawaanAngka(
        { nama: "lama_bulan", jenis: "angka", bawaan: 24.5 },
        kontrak,
      ),
    ).toBe(25);
    expect(
      hitungNilaiBawaanAngka(
        { nama: "biaya_ribu", jenis: "angka", bawaan: 24.5 },
        kontrak,
      ),
    ).toBe(24.5);

    // Penyesuaian #4: kolom kosong -> null, koma sebagai desimal
    expect(parseInputAngkaForm("")).toBeNull();
    expect(parseInputAngkaForm("   ")).toBeNull();
    expect(parseInputAngkaForm("12,5")).toBe(12.5);
    expect(parseInputAngkaForm("0")).toBe(0);
    expect(parseInputAngkaForm("-3,25")).toBe(-3.25);

    // Aturan 4: kontrak satu baris hanya fitur, tanpa min_baris dan tanpa unik
    const kontrakSatu = buatKontrakSatuBaris(kontrak, [
      "lama_bulan",
      "paket",
    ]);
    expect(kontrakSatu.tabel.min_baris).toBe(0);
    expect(kontrakSatu.kolom.map((k) => k.nama)).toEqual([
      "lama_bulan",
      "paket",
    ]);
    expect(kontrakSatu.kolom.every((k) => k.unik === false)).toBe(true);

    // Penyesuaian #5: eksperimen lama tanpa kontrakId dicari dari nama+versi; jika hilang jangan pakai kontrak aktif
    const kontrakV1: KontrakRekaman = {
      id: "k-v1",
      pemilikId: "coba",
      proyekId: "p1",
      nama: "pelanggan",
      versi: "1.0.0",
      status: "usang",
      isi: kontrak,
      catatan: "",
      dibuat: "2027-01-01T00:00:00.000Z",
    };
    const kontrakAktifV2: KontrakRekaman = {
      id: "k-v2",
      pemilikId: "coba",
      proyekId: "p1",
      nama: "pelanggan",
      versi: "2.0.0",
      status: "aktif",
      isi: { ...kontrak, versi: "2.0.0" },
      catatan: "",
      dibuat: "2027-01-02T00:00:00.000Z",
    };

    const eksLama: EksperimenRekaman = {
      id: "e-1",
      pemilikId: "coba",
      proyekId: "p1",
      nama: "berhenti",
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
      hashMesin: "h1",
      algoritma: ["logistic_regression"],
      konfigurasi: { split: "acak", porsi_uji: 0.2, lipatan: 5, acak: 42 },
      kolomBocorDipakai: [],
      hasil: {
        tugas: "klasifikasi",
        target: "berhenti",
        metrik: "f1_makro",
        papan: [
          { algoritma: "logistic_regression", rata_rata: 0.8, simpangan: 0.01 },
        ],
        pemenang: "logistic_regression",
        uji: { f1_makro: 0.82 },
        uji_dasar: { f1_makro: 0.34 },
        baris: { latih: 80, uji: 20, target_kosong: 0 },
        fitur: ["lama_bulan"],
        konfigurasi: { split: "acak", porsi_uji: 0.2, lipatan: 5, acak: 42 },
        penting: [{ fitur: "lama_bulan", nilai: 0.1 }],
      },
      modelTersimpan: true,
      modelUkuranByte: 100,
      tersinkronCloud: false,
      dibuat: "2027-01-01T00:00:00.000Z",
    };

    const temuLama = cariKontrakEksperimen(eksLama, [
      kontrakV1,
      kontrakAktifV2,
    ]);
    expect(temuLama.kontrak?.id).toBe("k-v1");
    expect(temuLama.tercatatTapiHilang).toBe(false);

    const hilang = cariKontrakEksperimen(eksLama, [kontrakAktifV2]);
    expect(hilang.kontrak).toBeNull();
    expect(hilang.tercatatTapiHilang).toBe(true);

    // datasetDesimal fallback ke versi data
    const versiKoma: VersiDataset = {
      id: "ds-1",
      pemilikId: "coba",
      proyekId: "p1",
      nomor: 1,
      namaFile: "pelanggan.csv",
      desimal: ",",
      asal: "unggah",
      waktuDibuat: "2027-01-01T00:00:00.000Z",
      sha256: "a".repeat(64),
      versiMesin: "0.1.7",
      hashMesin: "h1",
      bytes: new ArrayBuffer(4),
      profil: { baris: 1, jumlah_kolom: 1, duplikat: 0, kolom: [] },
      pratinjau: { kolom: [], baris: [], total_baris: 1 },
      koreksiTipe: {},
      indukId: null,
    };
    expect(ambilDesimalEksperimen(eksLama, [versiKoma])).toBe(",");

    // Aturan 12: beda versi mesin dicantumkan di nama kartu model
    const infoBeda = buatInfoKartuModel(eksLama, "0.1.7");
    expect(infoBeda.nama).toBe("berhenti (mesin v0.1.6, diekspor v0.1.7)");
    const infoSama = buatInfoKartuModel(eksLama, "0.1.6");
    expect(infoSama.nama).toBe("berhenti");

    // Nama file data aman untuk paket ZIP
    expect(namaFileDataUntukPaket("pelanggan.csv")).toBe("pelanggan.csv");
    expect(namaFileDataUntukPaket("model.joblib")).toBe("model.joblib.csv");

    // Verifikasi SHA-256 model
    const dataModel = new Uint8Array([10, 20, 30, 40]).buffer;
    const modelTanpaSha: ModelLokalRekaman = {
      id: "e-1",
      pemilikId: "coba",
      proyekId: "p1",
      eksperimenId: "e-1",
      datasetId: "ds-1",
      versiMesin: "0.1.7",
      ukuranByte: 4,
      bytes: dataModel,
      dibuat: "2027-01-01T00:00:00.000Z",
    };
    const cekTanpaSha = await verifikasiSha256Model(modelTanpaSha);
    expect(cekTanpaSha.sah).toBe(false);

    const cekSalahSha = await verifikasiSha256Model({
      ...modelTanpaSha,
      sha256: "0".repeat(64),
    });
    expect(cekSalahSha.sah).toBe(false);

    // Memori hasil prediksi terikat ke pemilik + proyek + eksperimen
    hapusHasilPrediksiMemori();
    simpanHasilPrediksiMemori({
      pemilikId: "coba",
      proyekId: "p1",
      eksperimenId: "e-1",
      eksperimenNama: "berhenti",
      jumlahBaris: 2,
      pratinjau: { kolom: ["prediksi"], baris: [["ya"]], total_baris: 2 },
      ringkasan: { jenis: "klasifikasi", hitung: { ya: 2 } },
      csvAman: "prediksi\nya\nya\n",
      dibuatPada: "2027-01-01T00:00:00.000Z",
    });
    expect(ambilHasilPrediksiMemori("coba", "p1", "e-1")?.jumlahBaris).toBe(2);
    expect(ambilHasilPrediksiMemori("akun-lain", "p1", "e-1")).toBeNull();
    expect(ambilHasilPrediksiMemori("coba", "p2", "e-1")).toBeNull();
    expect(ambilHasilPrediksiMemori("coba", "p1", "e-2")).toBeNull();
    hapusHasilPrediksiMemori();
    expect(ambilHasilPrediksiMemori("coba", "p1", "e-1")).toBeNull();
  });
});

test.describe("Tahap 5B: Alur lengkap Prediksi, Unduh, ZIP desktop, dan Anti-Tamper", () => {
  test.setTimeout(420_000);

  test("unggah, kontrak, latih, muat ulang, batal & prediksi, tolak bermasalah, ZIP desktop sama persis, notebook 0,828, dan tolak ubah 1 byte", async ({
    page,
  }) => {
    const proyekId = "uji-t5b";

    // 1. Unggah contoh pelanggan.csv
    await page.goto(`/proyek/${proyekId}/data`);
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 180_000,
    });

    // 2. Buat dan aktifkan kontrak data dari pelanggan.csv
    await page.goto(`/proyek/${proyekId}/kontrak`);
    await page.getByTestId("tombol-usulkan-kontrak").click();
    await expect(page.getByTestId("editor-kontrak")).toBeVisible({
      timeout: 120_000,
    });
    await page.getByTestId("tombol-simpan-draf").click();
    await expect(page.getByTestId("tombol-buka-aktifkan")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("tombol-buka-aktifkan").click();
    await page.getByTestId("tombol-konfirmasi-aktifkan").click();
    await expect(page.getByTestId("status-kontrak-editor")).toContainText(
      "Aktif (terkunci, baca saja)",
      { timeout: 30_000 },
    );
    await page.getByTestId("tombol-periksa-data-proyek").click();
    await expect(page.getByTestId("pita-status-badge")).toHaveText("Lolos", {
      timeout: 60_000,
    });

    // 3. Latih model berhenti (6 algoritma, 5 lipatan, 20% uji -> F1 0,828)
    await page.goto(`/proyek/${proyekId}/model`);
    await expect(page.getByTestId("pilih-target-model")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("pilih-target-model").selectOption("berhenti");
    await expect(page.getByTestId("ringkasan-saran-tugas")).toContainText(
      "klasifikasi",
      { timeout: 120_000 },
    );
    await page.getByTestId("tombol-mulai-latih").click();
    await expect(page.getByTestId("hasil-pemenang-model")).toHaveText(
      "Logistic Regression",
      { timeout: 180_000 },
    );

    // 4. Muat ulang halaman lalu buka Prediksi
    await page.reload();
    await page.goto(`/proyek/${proyekId}/prediksi`);

    // Penyesuaian #10: uji batal saat memuat lalu muat ulang & lanjut sampai berhasil
    await expect(page.getByTestId("tombol-batal-prediksi")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("tombol-batal-prediksi").click();
    await expect(page.getByTestId("info-prediksi")).toContainText("dibatalkan");

    await page.getByTestId("tombol-muat-ulang-model").click();
    await expect(page.getByTestId("panel-prediksi-satu-baris")).toBeVisible({
      timeout: 180_000,
    });

    // 5. Uji form satu baris: bilangan_bulat dibulatkan, nilai_sah tanpa "Lainnya", tanpa nomor baris saat ditolak
    const nilaiLamaBulan = await page
      .getByTestId("input-baris-lama_bulan")
      .inputValue();
    expect(Number.isInteger(Number(nilaiLamaBulan))).toBe(true);

    const opsiPaket = await page
      .getByTestId("input-baris-paket")
      .locator("option")
      .allTextContents();
    expect(opsiPaket.some((o) => o.toLowerCase().includes("lainnya"))).toBe(
      false,
    );

    // Prediksi satu baris valid (pakai koma di biaya_ribu)
    await page.getByTestId("input-baris-biaya_ribu").fill("150,5");
    await page.getByTestId("tombol-prediksi-satu-baris").click();
    await expect(
      page.getByTestId("hasil-prediksi-satu-baris"),
    ).toBeVisible({ timeout: 60_000 });
    const nilaiPredSatu = (
      await page.getByTestId("nilai-prediksi-satu-baris").textContent()
    )?.trim();
    expect(["ya", "tidak"]).toContain(nilaiPredSatu);

    // Input kosong pada kolom wajib -> ditolak tanpa nomor baris (Penyesuaian #8)
    await page.getByTestId("input-baris-lama_bulan").fill("");
    await page.getByTestId("tombol-prediksi-satu-baris").click();
    await expect(page.getByTestId("temuan-satu-baris")).toBeVisible({
      timeout: 30_000,
    });
    const teksTemuanSatu =
      (await page.getByTestId("temuan-satu-baris").textContent()) ?? "";
    expect(teksTemuanSatu).not.toContain("Contoh baris");
    expect(teksTemuanSatu).not.toMatch(/baris\s+\d/i);

    // 6. Uji pelanggan_baru_bermasalah.csv ditolak dan TIDAK menghasilkan prediksi
    await expect(
      page.getByTestId("kunci-fitur-prediksi-paket"),
    ).toBeDisabled();
    await page
      .getByTestId("input-csv-prediksi")
      .setInputFiles(JALUR_PELANGGAN_BERMASALAH_CSV);
    await page.getByTestId("tombol-prediksi-csv").click();
    await expect(page.getByTestId("ditolak-prediksi-csv")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("hasil-prediksi-csv")).toHaveCount(0);
    const teksDitolak =
      (await page.getByTestId("ditolak-prediksi-csv").textContent()) ?? "";
    expect(teksDitolak).toContain("2");
    expect(teksDitolak).toContain("5");
    expect(teksDitolak).toContain("9");
    expect(teksDitolak).toContain("11");

    // 7. Uji prediksi CSV valid (pelanggan.csv) dan tangkap hasil unduhan CSV browser
    await page
      .getByTestId("input-csv-prediksi")
      .setInputFiles(JALUR_PELANGGAN_CSV);
    await page.getByTestId("tombol-prediksi-csv").click();
    await expect(page.getByTestId("hasil-prediksi-csv")).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.getByTestId("jumlah-baris-prediksi")).toHaveText("1.200");
    // Maksimal 100 baris pratinjau
    await expect(
      page.getByTestId("tabel-hasil-prediksi").locator("tbody tr"),
    ).toHaveCount(100);

    const [unduhCsvBrowser] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("tombol-unduh-hasil-prediksi").click(),
    ]);
    const jalurCsvBrowser = await unduhCsvBrowser.path();
    expect(jalurCsvBrowser).not.toBeNull();
    const isiCsvBrowser = fs.readFileSync(jalurCsvBrowser!, "utf8");
    expect(isiCsvBrowser.startsWith("\uFEFF")).toBe(true);
    const prediksiBrowser = bacaKolomPrediksiCsv(isiCsvBrowser);
    expect(prediksiBrowser.length).toBe(1200);

    // Pastikan sessionStorage tidak menyimpan hasil prediksi (Keputusan Q1)
    const isiSession = await page.evaluate(() =>
      Object.keys(window.sessionStorage),
    );
    expect(
      isiSession.some((k) => k.toLowerCase().includes("prediksi")),
    ).toBe(false);

    // Cek responsif 390 px di halaman Prediksi
    await page.setViewportSize({ width: 390, height: 844 });
    const meluberPrediksi = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(meluberPrediksi).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });

    // 8. Pindah lewat tautan sidebar ke Unduh agar memori sesi tetap terbawa
    await page.getByRole("link", { name: "Unduh" }).click();
    await expect(page.getByTestId("pilih-eksperimen-unduh")).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.getByTestId("tombol-unduh-prediksi-memori"),
    ).toBeVisible();
    await expect(page.getByTestId("peringatan-keamanan-joblib")).toContainText(
      "menjalankan kode",
    );
    await expect(
      page.getByTestId("cek-sertakan-data-latih"),
    ).not.toBeChecked();

    // Cek kartu model HTML diunduh sebagai file, tanpa tag <script
    const [unduhKartu] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("tombol-unduh-kartu-model").click(),
    ]);
    const jalurKartu = await unduhKartu.path();
    const htmlKartu = fs.readFileSync(jalurKartu!, "utf8");
    expect(htmlKartu.toLowerCase()).toContain("<!doctype html>");
    expect(htmlKartu).toContain("0,828");
    expect(htmlKartu.toLowerCase()).not.toContain("<script");

    // Aktifkan sertakan data latih -> muncul peringatan -> unduh paket ZIP
    await page.getByTestId("cek-sertakan-data-latih").check();
    await expect(page.getByTestId("peringatan-sertakan-data")).toBeVisible();

    const [unduhZip] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("tombol-unduh-paket").click(),
    ]);
    const jalurZipUnduhan = await unduhZip.path();
    expect(jalurZipUnduhan).not.toBeNull();

    // 9. Ekstrak ZIP & jalankan prediksi.py + eksperimen.ipynb di Python desktop
    const pythonBin = temukanPythonDesktop();
    const dirSementara = fs.mkdtempSync(
      path.join(os.tmpdir(), "racikdata-zip-"),
    );

    try {
      const jalurZipLokal = path.join(dirSementara, "paket.zip");
      fs.copyFileSync(jalurZipUnduhan!, jalurZipLokal);

      // Ekstrak ZIP memakai Python standar (lintas OS Windows/Linux)
      execFileSync(
        pythonBin,
        [
          "-c",
          "import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])",
          jalurZipLokal,
          dirSementara,
        ],
        { encoding: "utf8" },
      );

      expect(fs.existsSync(path.join(dirSementara, "prediksi.py"))).toBe(true);
      expect(fs.existsSync(path.join(dirSementara, "eksperimen.ipynb"))).toBe(
        true,
      );
      expect(fs.existsSync(path.join(dirSementara, "model.joblib"))).toBe(true);
      expect(fs.existsSync(path.join(dirSementara, "pelanggan.csv"))).toBe(
        true,
      );

      // Jalankan prediksi.py di desktop dan bandingkan persis dengan prediksi browser
      execFileSync(pythonBin, ["prediksi.py", "pelanggan.csv"], {
        cwd: dirSementara,
        encoding: "utf8",
      });
      const hasilDesktopPath = path.join(
        dirSementara,
        "pelanggan_prediksi.csv",
      );
      expect(fs.existsSync(hasilDesktopPath)).toBe(true);
      const prediksiDesktop = bacaKolomPrediksiCsv(
        fs.readFileSync(hasilDesktopPath, "utf8"),
      );
      expect(prediksiDesktop).toEqual(prediksiBrowser);

      // Jalankan seluruh sel kode di eksperimen.ipynb dari awal sampai akhir
      const nb = JSON.parse(
        fs.readFileSync(path.join(dirSementara, "eksperimen.ipynb"), "utf8"),
      ) as { cells: Array<{ cell_type: string; source: string[] }> };
      const kodeNb = nb.cells
        .filter((c) => c.cell_type === "code")
        .map((c) => c.source.join(""))
        .join("\n\n");
      fs.writeFileSync(path.join(dirSementara, "jalankan_nb.py"), kodeNb);

      const stdoutNb = execFileSync(pythonBin, ["jalankan_nb.py"], {
        cwd: dirSementara,
        encoding: "utf8",
      });
      const hasilNb = JSON.parse(stdoutNb) as {
        pemenang: string;
        uji: { f1_makro: number };
      };
      expect(hasilNb.pemenang).toBe("logistic_regression");
      expect(Math.abs(hasilNb.uji.f1_makro - 0.828)).toBeLessThanOrEqual(0.01);
    } finally {
      fs.rmSync(dirSementara, { recursive: true, force: true });
    }

    // Muat ulang halaman Unduh -> memori hasil prediksi harus kosong (Keputusan Q1)
    await page.reload();
    await expect(
      page.getByTestId("info-prediksi-memori-kosong"),
    ).toBeVisible({ timeout: 30_000 });

    // Cek responsif 390 px di halaman Unduh
    await page.setViewportSize({ width: 390, height: 844 });
    const meluberUnduh = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(meluberUnduh).toBe(false);
    await page.setViewportSize({ width: 1280, height: 900 });

    // 10. Ubah 1 byte model di IndexedDB -> harus ditolak sebelum dimuat
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("racikdata_lokal");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("model_lokal", "readwrite");
          const store = tx.objectStore("model_lokal");
          const getAll = store.getAll();
          getAll.onsuccess = () => {
            const daftar = getAll.result as Array<{
              bytes: ArrayBuffer;
              [k: string]: unknown;
            }>;
            for (const item of daftar) {
              const salinan = new Uint8Array(item.bytes.slice(0));
              salinan[0] = salinan[0] ^ 0xff;
              store.put({ ...item, bytes: salinan.buffer });
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });

    await page.goto(`/proyek/${proyekId}/prediksi`);
    await expect(page.getByTestId("galat-verifikasi-model")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("galat-verifikasi-model")).toContainText(
      "SHA-256",
    );
    await expect(page.getByTestId("panel-prediksi-satu-baris")).toHaveCount(0);
    await expect(page.getByTestId("panel-prediksi-csv")).toHaveCount(0);
  });

  test("mode akun: prediksi dan unduh tidak mengirim baris data, file baru, atau byte model ke jaringan", async ({
    page,
  }) => {
    const proyekUuid = "55555555-5555-4555-8555-555555555555";
    const userUji = {
      id: "11111111-1111-4111-8111-111111111111",
      aud: "authenticated",
      role: "authenticated",
      email: "uji-prediksi@contoh.local",
      user_metadata: {
        user_name: "uji-prediksi",
        full_name: "Pengguna Uji Prediksi",
      },
    };
    await pasangKonfigSupabasePalsu(page, userUji);

    const datasetCloudList: Array<Record<string, unknown>> = [];
    const eksperimenCloudList: Array<Record<string, unknown>> = [];
    const catatanJaringanSelamaPrediksiUnduh: Array<{
      method: string;
      url: string;
      body: string;
    }> = [];
    let rekamJaringan = false;

    await page.route("**/auth/v1/**", async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      const body = req.postData() ?? "";
      if (rekamJaringan) {
        catatanJaringanSelamaPrediksiUnduh.push({ method, url, body });
      }
      if (url.includes("/user")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(userUji),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          access_token: "token-uji-prediksi",
          refresh_token: "refresh-uji-prediksi",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: userUji,
        }),
      });
    });

    await page.route("**/rest/v1/**", async (route) => {
      const req = route.request();
      const url = req.url();
      const method = req.method();
      const body = req.postData() ?? "";

      if (rekamJaringan) {
        catatanJaringanSelamaPrediksiUnduh.push({ method, url, body });
      }

      if (url.includes("/rest/v1/proyek")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: proyekUuid,
            user_id: userUji.id,
            nama: "Proyek Audit Jaringan",
            deskripsi: "",
            dibuat: "2027-01-01T00:00:00.000Z",
            diubah: "2027-01-01T00:00:00.000Z",
          }),
        });
      }
      if (url.includes("/rest/v1/dataset")) {
        if (method === "POST") {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          const row = {
            ...parsed,
            id: parsed.id ?? "66666666-6666-4666-8666-666666666666",
            user_id: userUji.id,
            dibuat: "2027-01-01T00:00:00.000Z",
          };
          datasetCloudList.push(row);
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(row),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(datasetCloudList),
        });
      }
      if (url.includes("/rest/v1/eksperimen")) {
        if (method === "POST") {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          const row = {
            ...parsed,
            user_id: userUji.id,
            dibuat: "2027-01-01T00:05:00.000Z",
          };
          eksperimenCloudList.push(row);
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(row),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(eksperimenCloudList),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    // Unggah pelanggan.csv dan latih cepat dengan 1 algoritma agar cepat
    await page.goto(`/proyek/${proyekUuid}/data`);
    await page.getByTestId("tombol-data-contoh").click();
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 180_000,
    });

    await page.goto(`/proyek/${proyekUuid}/model`);
    await page.getByTestId("pilih-target-model").selectOption("berhenti");
    await expect(page.getByTestId("ringkasan-saran-tugas")).toContainText(
      "klasifikasi",
      { timeout: 120_000 },
    );
    for (const alg of ["knn", "naive_bayes", "svm", "decision_tree", "random_forest"]) {
      await page.getByTestId(`algoritma-cek-${alg}`).uncheck();
    }
    await page.getByTestId("tombol-mulai-latih").click();
    await expect(page.getByTestId("hasil-pemenang-model")).toBeVisible({
      timeout: 180_000,
    });

    // Mulai audit jaringan penuh selama Prediksi dan Unduh
    rekamJaringan = true;

    await page.goto(`/proyek/${proyekUuid}/prediksi`);
    await expect(page.getByTestId("panel-prediksi-csv")).toBeVisible({
      timeout: 180_000,
    });

    // Buat CSV baru berisi kolom pribadi no_hp + penanda unik yang TIDAK BOLEH keluar ke jaringan
    const csvSentinel = Buffer.from(
      "id_pelanggan,no_hp,kota,paket,lama_bulan,biaya_ribu,jumlah_keluhan,aktif_minggu_lalu\n" +
        "RAHASIA_BARIS_BARU_999,081234567890,Bandung,standar,12,210,1,ya\n",
      "utf8",
    );
    await page.getByTestId("input-csv-prediksi").setInputFiles({
      name: "baru_rahasia.csv",
      mimeType: "text/csv",
      buffer: csvSentinel,
    });
    await page.getByTestId("tombol-prediksi-csv").click();
    await expect(page.getByTestId("hasil-prediksi-csv")).toBeVisible({
      timeout: 60_000,
    });
    // Pastikan kolom no_hp disamarkan di tampilan pratinjau
    await expect(page.getByTestId("tabel-hasil-prediksi")).toContainText(
      "*** (disamarkan)",
    );
    await expect(page.getByTestId("tabel-hasil-prediksi")).not.toContainText(
      "081234567890",
    );

    // Pindah ke Unduh dan unduh paket ZIP
    await page.getByRole("link", { name: "Unduh" }).click();
    await expect(page.getByTestId("tombol-unduh-paket")).toBeVisible({
      timeout: 30_000,
    });
    await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("tombol-unduh-paket").click(),
    ]);

    // Verifikasi: ZERO write request dan ZERO kebocoran isi baris / file baru / byte model
    const permintaanTulis = catatanJaringanSelamaPrediksiUnduh.filter(
      (r) => r.method !== "GET" && r.method !== "HEAD",
    );
    expect(permintaanTulis).toEqual([]);

    const gabunganSemua = catatanJaringanSelamaPrediksiUnduh
      .map((r) => `${r.url} ${r.body}`)
      .join("\n");
    expect(gabunganSemua).not.toContain("RAHASIA_BARIS_BARU_999");
    expect(gabunganSemua).not.toContain("baru_rahasia.csv");
    expect(gabunganSemua).not.toContain("Bandung");
    expect(gabunganSemua).not.toContain("P00000");
    expect(gabunganSemua).not.toContain("joblib");
  });
});
