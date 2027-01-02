import { expect, test, type Page } from "@playwright/test";

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  role: "authenticated",
  email: "akun-a@contoh.lokal",
  user_metadata: { user_name: "pengguna-a" },
  app_metadata: { provider: "github", providers: ["github"] },
  created_at: "2026-12-30T00:00:00.000Z",
};

const USER_B = {
  id: "22222222-2222-4222-8222-222222222222",
  aud: "authenticated",
  role: "authenticated",
  email: "akun-b@contoh.lokal",
  user_metadata: { user_name: "pengguna-b" },
  app_metadata: { provider: "github", providers: ["github"] },
  created_at: "2026-12-30T00:00:00.000Z",
};

function buatSesiPalsu(user: typeof USER_A) {
  return {
    access_token: `token-palsu-${user.id}`,
    refresh_token: `refresh-palsu-${user.id}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
}

async function pasangKonfigSupabaseUji(
  page: Page,
  sesi?: ReturnType<typeof buatSesiPalsu>,
): Promise<void> {
  await page.addInitScript(
    ({ sesiAwal }) => {
      window.__RACIKDATA_UJI_SUPABASE__ = {
        url: "https://supabase-uji.invalid",
        kunci: "sb_publishable_uji_ci_tanpa_rahasia",
      };

      if (sesiAwal) {
        window.localStorage.setItem(
          "racikdata-auth-token",
          JSON.stringify(sesiAwal),
        );
      }
    },
    { sesiAwal: sesi ?? null },
  );
}

async function tanamSesiKeStorageAktif(
  page: Page,
  sesi: ReturnType<typeof buatSesiPalsu>,
): Promise<void> {
  await page.evaluate((s) => {
    window.localStorage.setItem("racikdata-auth-token", JSON.stringify(s));
  }, sesi);
}

test.describe("Tahap 3: Auth GitHub, isolasi per akun, allowlist metadata, dan migrasi idempoten", () => {
  test("halaman /masuk hanya punya tombol GitHub, menolak tujuan luar situs, dan callback PKCE tukar sekali", async ({
    page,
  }) => {
    await pasangKonfigSupabaseUji(page);

    let jumlahTukarKode = 0;
    await page.route("**/auth/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/token")) {
        jumlahTukarKode += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(buatSesiPalsu(USER_A)),
        });
      }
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
        body: JSON.stringify({}),
      });
    });

    await page.route("**/rest/v1/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      }),
    );

    // 1. Tolak URL eksternal dan protocol-relative
    await page.goto("/masuk?tujuan=https://jahat.contoh/curi");
    await expect(page.getByTestId("tombol-masuk-github")).toBeVisible();
    await expect(page.getByText(/google/i)).toHaveCount(0);
    await expect(page.locator('input[type="email"]')).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByTestId("tujuan-masuk-aman")).toHaveText("/proyek");

    await page.goto("/masuk?tujuan=//jahat.contoh/path");
    await expect(page.getByTestId("tujuan-masuk-aman")).toHaveText("/proyek");

    await page.goto("/masuk?tujuan=/proyek/awal/data");
    await expect(page.getByTestId("tujuan-masuk-aman")).toHaveText(
      "/proyek/awal/data",
    );

    // 2. Callback dibatalkan menampilkan pesan dan tombol Coba lagi
    await page.goto(
      "/auth/callback?error=access_denied&tujuan=/proyek/awal/data",
    );
    await expect(page.getByTestId("galat-callback")).toContainText(
      "dibatalkan",
    );
    await expect(page.getByTestId("tombol-coba-lagi-login")).toBeVisible();

    // 3. Callback dengan kode PKCE hanya menukar satu kali walau Strict Mode
    await page.evaluate(() => {
      window.localStorage.setItem(
        "racikdata-auth-token-code-verifier",
        JSON.stringify("verifier-uji-123"),
      );
    });
    await page.goto("/auth/callback?code=kode-pkce-sekali&tujuan=/proyek");
    await page.waitForTimeout(800);
    expect(jumlahTukarKode).toBeLessThanOrEqual(1);
  });

  test("migrasi IndexedDB v1 (versi 0.1.0) ke v2, isolasi data antar akun A dan B, proyek tidak ditemukan, dan keluar hapus data lokal", async ({
    page,
  }) => {
    await pasangKonfigSupabaseUji(page);

    let penggunaAktif: typeof USER_A | null = null;
    let logoutUrlTerakhir = "";

    await page.route("**/auth/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/logout")) {
        logoutUrlTerakhir = url;
        penggunaAktif = null;
        return route.fulfill({ status: 204, body: "" });
      }
      if (url.includes("/user")) {
        return route.fulfill({
          status: penggunaAktif ? 200 : 401,
          contentType: "application/json",
          body: JSON.stringify(penggunaAktif ?? { message: "Unauthorized" }),
        });
      }
      if (url.includes("/token") && penggunaAktif) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(buatSesiPalsu(penggunaAktif)),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({}),
      });
    });

    const proyekAId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const proyekTakAdaId = "99999999-9999-4999-8999-999999999999";

    await page.route("**/rest/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/rest/v1/proyek")) {
        if (
          penggunaAktif?.id === USER_A.id &&
          url.includes(`id=eq.${proyekAId}`)
        ) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              id: proyekAId,
              user_id: USER_A.id,
              nama: "Proyek Akun A",
              deskripsi: "Milik A",
              dibuat: "2026-12-30T00:00:00.000Z",
              diubah: "2026-12-30T00:00:00.000Z",
            }),
          });
        }
        // RLS menyembunyikan milik orang lain dan proyek tidak ada (keduanya kosong/null)
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "null",
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    // 1. Tanam database IndexedDB v1 dengan rekaman lama 0.1.0 (tanpa pemilikId & hashMesin)
    await page.goto("/");
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const hapus = indexedDB.deleteDatabase("racikdata_lokal");
        hapus.onsuccess = () => resolve();
        hapus.onerror = () => reject(hapus.error);
      });

      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("racikdata_lokal", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          const store = db.createObjectStore("versi_dataset", {
            keyPath: "id",
          });
          store.createIndex("proyekId", "proyekId", { unique: false });
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("versi_dataset", "readwrite");
          tx.objectStore("versi_dataset").add({
            id: "lama-v1",
            proyekId: "awal",
            nomor: 1,
            namaFile: "data_lama_010.csv",
            desimal: ".",
            asal: "unggah",
            waktuDibuat: "2026-12-30T00:00:00.000Z",
            sha256: "a".repeat(64),
            versiMesin: "0.1.0",
            bytes: new TextEncoder().encode("x,y\n1,2\n").buffer,
            profil: {
              baris: 1,
              jumlah_kolom: 2,
              duplikat: 0,
              kolom: [
                {
                  nama: "x",
                  tipe: "bilangan_bulat",
                  kosong: 0,
                  kosong_persen: 0,
                  unik: 1,
                },
                {
                  nama: "y",
                  tipe: "bilangan_bulat",
                  kosong: 0,
                  kosong_persen: 0,
                  unik: 1,
                },
              ],
            },
            pratinjau: { kolom: ["x", "y"], baris: [[1, 2]], total_baris: 1 },
            koreksiTipe: {},
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });

    // Buka halaman mode coba -> migrasi v1 -> v2 berjalan dan data 0.1.0 tetap terbuka
    await page.goto("/proyek/awal/data");
    await expect(page.getByTestId("versi-item-1")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("versi-item-1")).toHaveAttribute(
      "data-versi-mesin",
      "0.1.0",
    );
    await expect(page.getByTestId("versi-item-1")).toContainText(
      "data_lama_010.csv",
    );

    // 2. Tanam data lokal milik Akun A di IndexedDB v2
    await page.evaluate(
      async ({ userAId, pid }) => {
        await new Promise<void>((resolve, reject) => {
          const req = indexedDB.open("racikdata_lokal", 2);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("versi_dataset", "readwrite");
            tx.objectStore("versi_dataset").add({
              id: `${userAId}::${pid}::v1`,
              pemilikId: userAId,
              proyekId: pid,
              nomor: 1,
              namaFile: "rahasia_akun_a.csv",
              desimal: ".",
              asal: "unggah",
              waktuDibuat: "2026-12-30T00:00:00.000Z",
              sha256: "b".repeat(64),
              versiMesin: "0.1.1",
              hashMesin: "hashuji12345",
              bytes: new TextEncoder().encode("k,v\n10,20\n").buffer,
              profil: {
                baris: 1,
                jumlah_kolom: 2,
                duplikat: 0,
                kolom: [
                  {
                    nama: "k",
                    tipe: "bilangan_bulat",
                    kosong: 0,
                    kosong_persen: 0,
                    unik: 1,
                  },
                  {
                    nama: "v",
                    tipe: "bilangan_bulat",
                    kosong: 0,
                    kosong_persen: 0,
                    unik: 1,
                  },
                ],
              },
              pratinjau: {
                kolom: ["k", "v"],
                baris: [[10, 20]],
                total_baris: 1,
              },
              koreksiTipe: {},
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        });
      },
      { userAId: USER_A.id, pid: proyekAId },
    );

    // 3. Masuk sebagai Akun B di browser yang sama: proyek A dan proyek tak ada menampilkan pesan sama "Proyek tidak ditemukan"
    penggunaAktif = USER_B;
    await page.goto("/masuk");
    await tanamSesiKeStorageAktif(page, buatSesiPalsu(USER_B));

    await page.goto(`/proyek/${proyekAId}/data`);
    await expect(page.getByTestId("proyek-tidak-ditemukan")).toContainText(
      "Proyek tidak ditemukan",
    );
    await expect(page.getByText("rahasia_akun_a.csv")).toHaveCount(0);

    await page.goto(`/proyek/${proyekTakAdaId}/data`);
    await expect(page.getByTestId("proyek-tidak-ditemukan")).toContainText(
      "Proyek tidak ditemukan",
    );

    // 4. Masuk sebagai Akun A: melihat data lokalnya sendiri, lalu keluar dengan menghapus data perangkat ini (scope=local)
    penggunaAktif = USER_A;
    await tanamSesiKeStorageAktif(page, buatSesiPalsu(USER_A));
    await page.goto(`/proyek/${proyekAId}/data`);
    await expect(page.getByTestId("versi-item-1")).toContainText(
      "rahasia_akun_a.csv",
    );

    await page.goto("/pengaturan");
    await expect(page.getByTestId("status-akun-masuk")).toContainText(
      "pengguna-a",
    );
    await page.getByTestId("cek-hapus-data-keluar").check();
    await page.getByTestId("tombol-keluar-akun").click();
    await expect(page.getByTestId("pesan-pengaturan")).toContainText(
      "data lokal akun telah dihapus",
    );
    expect(logoutUrlTerakhir).toContain("scope=local");

    // Pastikan data lokal Akun A terhapus di IndexedDB sementara data mode coba tetap ada
    const sisa = await page.evaluate(async (userAId) => {
      return await new Promise<{ akunA: number; coba: number }>(
        (resolve, reject) => {
          const req = indexedDB.open("racikdata_lokal", 2);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("versi_dataset", "readonly");
            const all = tx.objectStore("versi_dataset").getAll();
            all.onsuccess = () => {
              const rows = all.result as Array<{ pemilikId?: string }>;
              db.close();
              resolve({
                akunA: rows.filter((r) => r.pemilikId === userAId).length,
                coba: rows.filter((r) => r.pemilikId === "coba").length,
              });
            };
            all.onerror = () => reject(all.error);
          };
          req.onerror = () => reject(req.error);
        },
      );
    }, USER_A.id);

    expect(sisa.akunA).toBe(0);
    expect(sisa.coba).toBe(1);
  });

  test("migrasi mode coba gagal di tengah tidak hapus data lokal, percobaan ulang tidak buat proyek ganda, payload metadata allowlist ketat, dan CRUD proyek", async ({
    page,
  }) => {
    await pasangKonfigSupabaseUji(page, buatSesiPalsu(USER_A));

    const proyekDb = new Map<
      string,
      {
        id: string;
        user_id: string;
        nama: string;
        deskripsi: string;
        dibuat: string;
        diubah: string;
      }
    >();
    const datasetDb: Array<Record<string, unknown>> = [];
    const payloadDatasetTerkirim: Array<Record<string, unknown>> = [];
    let gagalkanDatasetPertama = true;
    let gagalkanHapusCloud = false;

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
        body: JSON.stringify(buatSesiPalsu(USER_A)),
      });
    });

    await page.route("**/rest/v1/**", async (route) => {
      const req = route.request();
      const method = req.method();
      const url = new URL(req.url());
      const path = url.pathname;

      if (path.endsWith("/proyek")) {
        if (method === "GET") {
          const filterId = url.searchParams.get("id");
          if (filterId?.startsWith("eq.")) {
            const id = filterId.slice(3);
            const ketemu = proyekDb.get(id) ?? null;
            return route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify(ketemu),
            });
          }
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(Array.from(proyekDb.values())),
          });
        }

        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as {
            id?: string;
            nama: string;
            deskripsi?: string;
          };
          const id = body.id ?? crypto.randomUUID();
          const sudahAda = proyekDb.get(id);
          const baris = sudahAda ?? {
            id,
            user_id: USER_A.id,
            nama: body.nama,
            deskripsi: body.deskripsi ?? "",
            dibuat: new Date().toISOString(),
            diubah: new Date().toISOString(),
          };
          proyekDb.set(id, baris);
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(baris),
          });
        }

        if (method === "PATCH") {
          const filterId = url.searchParams.get("id")?.replace(/^eq\./, "") ?? "";
          const body = JSON.parse(req.postData() ?? "{}") as {
            nama?: string;
            deskripsi?: string;
          };
          const lama = proyekDb.get(filterId);
          if (!lama) {
            return route.fulfill({ status: 404, body: "{}" });
          }
          const baru = {
            ...lama,
            nama: body.nama ?? lama.nama,
            deskripsi: body.deskripsi ?? lama.deskripsi,
            diubah: new Date().toISOString(),
          };
          proyekDb.set(filterId, baru);
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(baru),
          });
        }

        if (method === "DELETE") {
          if (gagalkanHapusCloud) {
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ message: "Server galat" }),
            });
          }
          const filterId = url.searchParams.get("id")?.replace(/^eq\./, "") ?? "";
          proyekDb.delete(filterId);
          return route.fulfill({ status: 204, body: "" });
        }
      }

      if (path.endsWith("/dataset")) {
        if (method === "GET") {
          const pid =
            url.searchParams.get("proyek_id")?.replace(/^eq\./, "") ?? "";
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(
              datasetDb.filter((d) => d.proyek_id === pid),
            ),
          });
        }

        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadDatasetTerkirim.push(body);

          if (gagalkanDatasetPertama) {
            gagalkanDatasetPertama = false;
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({ message: "Simulasi gagal di tengah" }),
            });
          }

          const baris = {
            id: crypto.randomUUID(),
            user_id: USER_A.id,
            dibuat: new Date().toISOString(),
            ...body,
          };
          datasetDb.push(baris);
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

    // Tanam 1 versi data mode coba dengan profil lengkap (ada min, maks, rata_rata, median, teratas, pratinjau, bytes)
    await page.goto("/");
    await tanamSesiKeStorageAktif(page, buatSesiPalsu(USER_A));
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("racikdata_lokal", 2);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("versi_dataset")) {
            const store = db.createObjectStore("versi_dataset", {
              keyPath: "id",
            });
            store.createIndex("proyekId", "proyekId", { unique: false });
            store.createIndex("pemilikId", "pemilikId", { unique: false });
            store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
              unique: false,
            });
          }
          if (!db.objectStoreNames.contains("migrasi_coba")) {
            db.createObjectStore("migrasi_coba", { keyPath: "id" });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("versi_dataset", "readwrite");
          tx.objectStore("versi_dataset").put({
            id: "coba::awal::v1",
            pemilikId: "coba",
            proyekId: "awal",
            nomor: 1,
            namaFile: "pelanggan.csv",
            desimal: ".",
            asal: "contoh",
            waktuDibuat: "2026-12-30T00:00:00.000Z",
            sha256: "c".repeat(64),
            versiMesin: "0.1.1",
            hashMesin: "abc123def456",
            bytes: new TextEncoder().encode(
              "id_pelanggan,kota,biaya_ribu\nP00000,Bandung,203.7\n",
            ).buffer,
            profil: {
              baris: 1,
              jumlah_kolom: 3,
              duplikat: 0,
              kolom: [
                {
                  nama: "id_pelanggan",
                  tipe: "teks",
                  kosong: 0,
                  kosong_persen: 0,
                  unik: 1,
                  teratas: { P00000: 1 },
                },
                {
                  nama: "kota",
                  tipe: "kategori",
                  kosong: 0,
                  kosong_persen: 0,
                  unik: 1,
                  teratas: { Bandung: 1 },
                },
                {
                  nama: "biaya_ribu",
                  tipe: "desimal",
                  kosong: 0,
                  kosong_persen: 0,
                  unik: 1,
                  min: 203.7,
                  maks: 203.7,
                  rata_rata: 203.7,
                  median: 203.7,
                  pencilan: 0,
                },
              ],
            },
            pratinjau: {
              kolom: ["id_pelanggan", "kota", "biaya_ribu"],
              baris: [["P00000", "Bandung", 203.7]],
              total_baris: 1,
            },
            koreksiTipe: { kota: "teks" },
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });

    await page.goto("/proyek");
    await expect(page.getByTestId("kartu-migrasi-coba")).toBeVisible();

    // Percobaan 1: gagal di tengah saat POST /rest/v1/dataset
    await page.getByTestId("tombol-mulai-migrasi-awal").click();
    await page.getByTestId("input-nama-migrasi").fill("Proyek Migrasi Uji");
    await page.getByTestId("cek-setuju-migrasi").check();
    await page.getByTestId("tombol-konfirmasi-migrasi").click();

    await expect(page.getByTestId("galat-proyek")).toBeVisible();
    // Kartu migrasi dan data mode coba masih utuh
    await expect(page.getByTestId("kartu-migrasi-coba")).toBeVisible();
    expect(proyekDb.size).toBe(1);

    // Percobaan 2 (retry): memakai UUID proyek yang sama dari checkpoint -> tidak membuat proyek ganda
    await page.getByTestId("tombol-konfirmasi-migrasi").click();
    await expect(page.getByTestId("pesan-proyek")).toContainText(
      'Berhasil memindahkan 1 versi data ke proyek "Proyek Migrasi Uji"',
    );
    expect(proyekDb.size).toBe(1);
    await expect(page.getByTestId("kartu-migrasi-coba")).toHaveCount(0);

    // Periksa payload metadata yang dikirim ke Supabase: allowlist ketat!
    expect(payloadDatasetTerkirim.length).toBeGreaterThanOrEqual(1);
    const payload = payloadDatasetTerkirim[payloadDatasetTerkirim.length - 1];
    const teksPayload = JSON.stringify(payload);

    // Tidak boleh ada isi CSV, pratinjau, teratas, min, maks, rata_rata, median
    expect(teksPayload).not.toContain("P00000");
    expect(teksPayload).not.toContain("Bandung");
    expect(teksPayload).not.toContain("203.7");
    expect(teksPayload).not.toContain('"teratas"');
    expect(teksPayload).not.toContain('"pratinjau"');
    expect(teksPayload).not.toContain('"bytes"');
    expect(teksPayload).not.toContain('"min"');
    expect(teksPayload).not.toContain('"maks"');
    expect(teksPayload).not.toContain('"rata_rata"');
    expect(teksPayload).not.toContain('"median"');

    const profilTerkirim = payload.profil as {
      baris: number;
      jumlah_kolom: number;
      duplikat: number;
      desimal: string;
      asal: string;
      koreksi_tipe: Record<string, string>;
      versi_mesin: string;
      hash_mesin: string;
      kolom: Array<Record<string, unknown>>;
    };

    expect(Object.keys(profilTerkirim).sort()).toEqual([
      "asal",
      "baris",
      "desimal",
      "duplikat",
      "hash_mesin",
      "jumlah_kolom",
      "kolom",
      "koreksi_tipe",
      "versi_mesin",
    ]);
    expect(profilTerkirim.versi_mesin).toBe("0.1.1");
    expect(profilTerkirim.hash_mesin).toBe("abc123def456");

    const kunciKolomDiizinkan = new Set([
      "nama",
      "tipe",
      "kosong",
      "kosong_persen",
      "unik",
      "pencilan",
    ]);
    for (const k of profilTerkirim.kolom) {
      for (const kunci of Object.keys(k)) {
        expect(kunciKolomDiizinkan.has(kunci)).toBe(true);
      }
    }

    // Uji CRUD proyek: buat, ubah nama, gagal hapus cloud (data lokal tetap ada), lalu hapus berhasil
    const proyekMigrasi = Array.from(proyekDb.values())[0];

    await page.getByTestId("input-nama-proyek").fill("Proyek Kedua");
    await page.getByTestId("tombol-buat-proyek").click();
    await expect(page.getByTestId("pesan-proyek")).toContainText(
      'Proyek "Proyek Kedua" berhasil dibuat',
    );
    expect(proyekDb.size).toBe(2);

    await page.getByTestId(`tombol-ubah-${proyekMigrasi.id}`).click();
    await page.getByTestId("input-ubah-nama-proyek").fill("Proyek Utama Baru");
    await page.getByTestId("tombol-simpan-ubah-proyek").click();
    await expect(page.getByTestId("pesan-proyek")).toContainText(
      'Nama proyek diperbarui menjadi "Proyek Utama Baru"',
    );

    // Gagal hapus di cloud -> data lokal tetap ada
    gagalkanHapusCloud = true;
    await page.getByTestId(`tombol-hapus-${proyekMigrasi.id}`).click();
    await page
      .getByTestId(`tombol-konfirmasi-hapus-${proyekMigrasi.id}`)
      .click();
    await expect(page.getByTestId("galat-proyek")).toContainText(
      "Data lokal di browser ini tidak dihapus",
    );

    // Hapus di cloud berhasil -> metadata dan data lokal ikut terhapus
    gagalkanHapusCloud = false;
    await page
      .getByTestId(`tombol-konfirmasi-hapus-${proyekMigrasi.id}`)
      .click();
    await expect(page.getByTestId("pesan-proyek")).toContainText(
      "Proyek dan data lokalnya berhasil dihapus",
    );

    const sisaLokalProyek = await page.evaluate(
      async ({ uid, pid }) => {
        return await new Promise<number>((resolve, reject) => {
          const req = indexedDB.open("racikdata_lokal", 2);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("versi_dataset", "readonly");
            const idx = tx.objectStore("versi_dataset").index("pemilik_proyek");
            const get = idx.getAll(IDBKeyRange.only([uid, pid]));
            get.onsuccess = () => {
              db.close();
              resolve(get.result.length);
            };
            get.onerror = () => reject(get.error);
          };
          req.onerror = () => reject(req.error);
        });
      },
      { uid: USER_A.id, pid: proyekMigrasi.id },
    );
    expect(sisaLokalProyek).toBe(0);
  });
});
