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

    // 2. Tanam data lokal milik Akun A di IndexedDB v3
    await page.evaluate(
      async ({ userAId, pid }) => {
        await new Promise<void>((resolve, reject) => {
          const req = indexedDB.open("racikdata_lokal");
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
          const req = indexedDB.open("racikdata_lokal");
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
    const kontrakDb: Array<Record<string, unknown>> = [];
    const pemeriksaanDb: Array<Record<string, unknown>> = [];
    const eksperimenDb: Array<Record<string, unknown>> = [];
    const payloadDatasetTerkirim: Array<Record<string, unknown>> = [];
    const urutanStatusKontrakTerkirim: string[] = [];
    const payloadKontrakTerkirim: Array<Record<string, unknown>> = [];
    const payloadPemeriksaanTerkirim: Array<Record<string, unknown>> = [];
    const payloadEksperimenTerkirim: Array<Record<string, unknown>> = [];
    let gagalkanDatasetPertama = true;
    let gagalkanHapusCloud = false;

    const idKontrakUsang = "11111111-1111-4111-8111-aaaaaaaa0001";
    const idKontrakAktif = "11111111-1111-4111-8111-aaaaaaaa0002";
    const idKontrakDraf = "11111111-1111-4111-8111-aaaaaaaa0003";
    const idPeriksaDataset = "22222222-2222-4222-8222-bbbbbbbb0001";
    const idPeriksaFileBaru = "22222222-2222-4222-8222-bbbbbbbb0002";
    const idEksperimenCoba = "33333333-3333-4333-8333-cccccccc0001";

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
            id: typeof body.id === "string" ? body.id : crypto.randomUUID(),
            user_id: USER_A.id,
            dibuat: new Date().toISOString(),
            ...body,
          };
          const indeksAda = datasetDb.findIndex((d) => d.id === baris.id);
          if (indeksAda >= 0) {
            datasetDb[indeksAda] = baris;
          } else {
            datasetDb.push(baris);
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(baris),
          });
        }
      }

      if (path.endsWith("/kontrak")) {
        if (method === "GET") {
          const pid =
            url.searchParams.get("proyek_id")?.replace(/^eq\./, "") ?? "";
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(
              kontrakDb.filter((k) => k.proyek_id === pid),
            ),
          });
        }

        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadKontrakTerkirim.push(body);
          urutanStatusKontrakTerkirim.push(String(body.status ?? ""));
          const sudah = kontrakDb.some((k) => k.id === body.id);
          if (!sudah) {
            kontrakDb.push({
              user_id: USER_A.id,
              dibuat: new Date().toISOString(),
              ...body,
            });
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        }
      }

      if (path.endsWith("/pemeriksaan")) {
        if (method === "GET") {
          const pid =
            url.searchParams.get("proyek_id")?.replace(/^eq\./, "") ?? "";
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(
              pemeriksaanDb.filter((p) => p.proyek_id === pid),
            ),
          });
        }

        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadPemeriksaanTerkirim.push(body);
          const sudah = pemeriksaanDb.some((p) => p.id === body.id);
          if (!sudah) {
            pemeriksaanDb.push({
              user_id: USER_A.id,
              dibuat: new Date().toISOString(),
              ...body,
            });
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        }
      }

      if (path.endsWith("/eksperimen")) {
        if (method === "GET") {
          const pid =
            url.searchParams.get("proyek_id")?.replace(/^eq\./, "") ?? "";
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(
              eksperimenDb.filter((e) => e.proyek_id === pid),
            ),
          });
        }

        if (method === "POST") {
          const body = JSON.parse(req.postData() ?? "{}") as Record<
            string,
            unknown
          >;
          payloadEksperimenTerkirim.push(body);
          const sudah = eksperimenDb.some((e) => e.id === body.id);
          if (!sudah) {
            eksperimenDb.push({
              user_id: USER_A.id,
              dibuat: new Date().toISOString(),
              ...body,
            });
          }
          return route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify(body),
          });
        }
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    // Tanam 2 versi data, 3 kontrak, 2 pemeriksaan, 1 eksperimen & model joblib di mode coba (IndexedDB v4)
    await page.goto("/");
    await tanamSesiKeStorageAktif(page, buatSesiPalsu(USER_A));
    await page.evaluate(
      async ({
        idUsang,
        idAktif,
        idDraf,
        idPeriksaDs,
        idPeriksaBaru,
        idEksCoba,
      }) => {
        await new Promise<void>((resolve, reject) => {
          const req = indexedDB.open("racikdata_lokal", 4);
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
            if (!db.objectStoreNames.contains("kontrak_lokal")) {
              const ks = db.createObjectStore("kontrak_lokal", {
                keyPath: "id",
              });
              ks.createIndex("pemilikId", "pemilikId", { unique: false });
              ks.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
                unique: false,
              });
            }
            if (!db.objectStoreNames.contains("pemeriksaan_lokal")) {
              const ps = db.createObjectStore("pemeriksaan_lokal", {
                keyPath: "id",
              });
              ps.createIndex("pemilikId", "pemilikId", { unique: false });
              ps.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
                unique: false,
              });
            }
            if (!db.objectStoreNames.contains("eksperimen_lokal")) {
              const es = db.createObjectStore("eksperimen_lokal", {
                keyPath: "id",
              });
              es.createIndex("pemilikId", "pemilikId", { unique: false });
              es.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
                unique: false,
              });
            }
            if (!db.objectStoreNames.contains("model_lokal")) {
              const ms = db.createObjectStore("model_lokal", {
                keyPath: "id",
              });
              ms.createIndex("pemilikId", "pemilikId", { unique: false });
              ms.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
                unique: false,
              });
            }
          };
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(
              [
                "versi_dataset",
                "kontrak_lokal",
                "pemeriksaan_lokal",
                "eksperimen_lokal",
                "model_lokal",
              ],
              "readwrite",
            );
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
              versiMesin: "0.1.3",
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
              indukId: null,
              resep: [],
            });

            // Tanam versi 2 hasil bersihkan dari versi 1 dengan resep yang menyentuh kolom pribadi (kota & no_hp)
            tx.objectStore("versi_dataset").put({
              id: "coba::awal::v2",
              pemilikId: "coba",
              proyekId: "awal",
              nomor: 2,
              namaFile: "pelanggan.csv",
              desimal: ".",
              asal: "bersihkan",
              waktuDibuat: "2026-12-30T00:05:00.000Z",
              sha256: "d".repeat(64),
              versiMesin: "0.1.5",
              hashMesin: "abc123def456",
              indukId: "coba::awal::v1",
              resep: [
                { jenis: "rapikan_spasi", kolom: null },
                {
                  jenis: "seragamkan",
                  kolom: "kota",
                  peta: { Bdg: "Bandung" },
                },
                {
                  jenis: "isi_kosong",
                  kolom: ["kota", "no_hp"],
                  nilai: "0812345",
                },
              ],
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
                  },
                  {
                    nama: "kota",
                    tipe: "kategori",
                    kosong: 0,
                    kosong_persen: 0,
                    unik: 1,
                  },
                  {
                    nama: "biaya_ribu",
                    tipe: "desimal",
                    kosong: 0,
                    kosong_persen: 0,
                    unik: 1,
                    pencilan: 0,
                  },
                ],
              },
              pratinjau: {
                kolom: ["id_pelanggan", "kota", "biaya_ribu"],
                baris: [["P00000", "Bandung", 203.7]],
                total_baris: 1,
              },
              koreksiTipe: {},
            });

            // Tanam kontrak dengan urutan acak (draf dulu, lalu aktif, lalu usang) untuk membuktikan migrasi mengurutkan usang -> aktif -> draf
            const kontrakStore = tx.objectStore("kontrak_lokal");
            kontrakStore.put({
              id: idDraf,
              pemilikId: "coba",
              proyekId: "awal",
              nama: "pelanggan",
              versi: "3.0.0",
              status: "draf",
              catatan: "Draf lanjutan",
              dibuat: "2026-12-30T03:00:00.000Z",
              diubah: "2026-12-30T03:00:00.000Z",
              isi: {
                nama: "pelanggan",
                versi: "3.0.0",
                status: "draf",
                tabel: { min_baris: 1 },
                kolom: [
                  {
                    nama: "kota",
                    tipe: "kategori",
                    wajib: true,
                    unik: false,
                    data_pribadi: true,
                    nilai_sah: ["Bandung"],
                    tingkat: "tolak",
                  },
                ],
              },
            });
            kontrakStore.put({
              id: idAktif,
              pemilikId: "coba",
              proyekId: "awal",
              nama: "pelanggan",
              versi: "2.0.0",
              status: "aktif",
              catatan: "Versi aktif",
              dibuat: "2026-12-30T02:00:00.000Z",
              diubah: "2026-12-30T02:00:00.000Z",
              isi: {
                nama: "pelanggan",
                versi: "2.0.0",
                status: "aktif",
                tabel: { min_baris: 1 },
                kolom: [
                  {
                    nama: "kota",
                    tipe: "kategori",
                    wajib: true,
                    unik: false,
                    data_pribadi: false,
                    tingkat: "tolak",
                  },
                ],
              },
            });
            kontrakStore.put({
              id: idUsang,
              pemilikId: "coba",
              proyekId: "awal",
              nama: "pelanggan",
              versi: "1.0.0",
              status: "usang",
              catatan: "Versi lama",
              dibuat: "2026-12-30T01:00:00.000Z",
              diubah: "2026-12-30T01:00:00.000Z",
              isi: {
                nama: "pelanggan",
                versi: "1.0.0",
                status: "usang",
                tabel: { min_baris: 1 },
                kolom: [
                  {
                    nama: "kota",
                    tipe: "kategori",
                    wajib: true,
                    unik: false,
                    data_pribadi: false,
                    tingkat: "tolak",
                  },
                ],
              },
            });

            const periksaStore = tx.objectStore("pemeriksaan_lokal");
            periksaStore.put({
              id: idPeriksaDs,
              pemilikId: "coba",
              proyekId: "awal",
              kontrakId: idAktif,
              kontrakNama: "pelanggan",
              kontrakVersi: "2.0.0",
              datasetId: "coba::awal::v1",
              datasetSha256: "c".repeat(64),
              namaBerkas: "pelanggan.csv",
              jumlahBaris: 1,
              kolomDiabaikan: [],
              sumber: "web",
              status: "lolos",
              temuan: [],
              dibuat: "2026-12-30T02:10:00.000Z",
            });
            periksaStore.put({
              id: idPeriksaBaru,
              pemilikId: "coba",
              proyekId: "awal",
              kontrakId: idAktif,
              kontrakNama: "pelanggan",
              kontrakVersi: "2.0.0",
              datasetId: null,
              datasetSha256: null,
              namaBerkas: null,
              jumlahBaris: 10,
              kolomDiabaikan: ["berhenti"],
              sumber: "web",
              status: "ditolak",
              temuan: [
                {
                  kolom: "kota",
                  aturan: "nilai_sah",
                  tingkat: "tolak",
                  jumlah: 1,
                  contoh_baris: [5],
                  pesan: "Ada 1 nilai tidak dikenal.",
                },
              ],
              dibuat: "2026-12-30T02:20:00.000Z",
            });

            tx.objectStore("eksperimen_lokal").put({
              id: idEksCoba,
              pemilikId: "coba",
              proyekId: "awal",
              nama: "kota (klasifikasi)",
              tugas: "klasifikasi",
              target: "kota",
              datasetId: "coba::awal::v1",
              datasetVersi: 1,
              datasetNama: "pelanggan.csv",
              datasetSha256: "c".repeat(64),
              kontrakNama: "pelanggan",
              kontrakVersi: "2.0.0",
              kontrakStatus: "lolos",
              versiMesin: "0.1.7",
              hashMesin: "abc123def456",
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
                target: "kota",
                metrik: "f1_makro",
                papan: [
                  {
                    algoritma: "logistic_regression",
                    rata_rata: 0.81,
                    simpangan: 0.02,
                  },
                ],
                pemenang: "logistic_regression",
                uji: { f1_makro: 0.82, akurasi_seimbang: 0.82, akurasi: 0.83 },
                uji_dasar: {
                  f1_makro: 0.34,
                  akurasi_seimbang: 0.5,
                  akurasi: 0.52,
                },
                baris: { latih: 80, uji: 20, target_kosong: 0 },
                fitur: ["biaya_ribu"],
                konfigurasi: { split: "acak", porsi_uji: 0.2, lipatan: 5, acak: 42 },
                penting: [{ fitur: "biaya_ribu", nilai: 0.2 }],
                kelas: ["Bandung", "Jakarta"],
                matriks: [
                  [9, 1],
                  [2, 8],
                ],
              },
              modelTersimpan: true,
              modelUkuranByte: 16,
              tersinkronCloud: false,
              dibuat: "2026-12-30T02:30:00.000Z",
            });
            tx.objectStore("model_lokal").put({
              id: idEksCoba,
              pemilikId: "coba",
              proyekId: "awal",
              eksperimenId: idEksCoba,
              datasetId: "coba::awal::v1",
              versiMesin: "0.1.7",
              ukuranByte: 16,
              sha256: "f".repeat(64),
              bytes: new Uint8Array([1, 2, 3, 4]).buffer,
              dibuat: "2026-12-30T02:30:00.000Z",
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
      {
        idUsang: idKontrakUsang,
        idAktif: idKontrakAktif,
        idDraf: idKontrakDraf,
        idPeriksaDs: idPeriksaDataset,
        idPeriksaBaru: idPeriksaFileBaru,
        idEksCoba: idEksperimenCoba,
      },
    );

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
      'Berhasil memindahkan 2 versi data ke proyek "Proyek Migrasi Uji"',
    );
    expect(proyekDb.size).toBe(1);
    await expect(page.getByTestId("kartu-migrasi-coba")).toHaveCount(0);

    // Periksa payload metadata yang dikirim ke Supabase: allowlist ketat + induk_id & resep tersanitasi!
    expect(payloadDatasetTerkirim.length).toBeGreaterThanOrEqual(2);
    const payloadV1 = payloadDatasetTerkirim.find((p) => p.versi === 1)!;
    const payloadV2 = payloadDatasetTerkirim.find((p) => p.versi === 2)!;
    const payload = payloadV1;
    const teksPayload = JSON.stringify(payload);
    const teksPayloadV2 = JSON.stringify(payloadV2);

    // Versi 1 (unggahan/contoh biasa) wajib induk_id = null; Versi 2 (hasil bersihkan) wajib menunjuk ke ID cloud Versi 1
    expect(payloadV1.induk_id).toBeNull();
    expect(payloadV1.resep).toEqual([]);
    const cloudV1 = datasetDb.find((d) => d.versi === 1)!;
    expect(payloadV2.induk_id).toBe(cloudV1.id);
    // Resep versi 2 pada kolom pribadi (kota dari kontrak & no_hp dari POLA_PRIBADI) disamarkan, nama kolom tetap boleh dikirim
    expect(teksPayloadV2).not.toContain("Bdg");
    expect(teksPayloadV2).not.toContain("Bandung");
    expect(teksPayloadV2).not.toContain("0812345");
    expect(teksPayloadV2).toContain('"peta_disamarkan":true');
    expect(teksPayloadV2).toContain('"nilai_disamarkan":true');
    expect(teksPayloadV2).toContain('"kota"');
    expect(teksPayloadV2).toContain('"no_hp"');

    // Pastikan indukId lokal di ruang akun menunjuk ke ID lokal baru milik akun, bukan ID mode coba
    const proyekMigrasiCek = Array.from(proyekDb.values())[0];
    const lokalAkunCek = await page.evaluate(
      async ({ uid, pid }) => {
        return await new Promise<Array<{ nomor: number; id: string; indukId: string | null }>>(
          (resolve, reject) => {
            const req = indexedDB.open("racikdata_lokal");
            req.onsuccess = () => {
              const db = req.result;
              const tx = db.transaction("versi_dataset", "readonly");
              const get = tx
                .objectStore("versi_dataset")
                .index("pemilik_proyek")
                .getAll(IDBKeyRange.only([uid, pid]));
              get.onsuccess = () => {
                const rows = get.result as Array<{
                  nomor: number;
                  id: string;
                  indukId?: string | null;
                }>;
                db.close();
                resolve(
                  rows.map((r) => ({
                    nomor: r.nomor,
                    id: r.id,
                    indukId: r.indukId ?? null,
                  })),
                );
              };
              get.onerror = () => reject(get.error);
            };
            req.onerror = () => reject(req.error);
          },
        );
      },
      { uid: USER_A.id, pid: proyekMigrasiCek.id },
    );
    const lokalV1 = lokalAkunCek.find((r) => r.nomor === 1)!;
    const lokalV2 = lokalAkunCek.find((r) => r.nomor === 2)!;
    expect(lokalV1.indukId).toBeNull();
    expect(lokalV2.indukId).toBe(lokalV1.id);
    expect(lokalV2.indukId).not.toBe("coba::awal::v1");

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
    expect(profilTerkirim.versi_mesin).toBe("0.1.3");
    expect(profilTerkirim.hash_mesin).toBe("abc123def456");

    // Pastikan kontrak ikut dipindahkan dengan urutan usang -> aktif -> draf, UUID sama, dan data pribadi tanpa nilai_sah
    expect(urutanStatusKontrakTerkirim).toEqual(["usang", "aktif", "draf"]);
    expect(kontrakDb.map((k) => k.id)).toEqual([
      idKontrakUsang,
      idKontrakAktif,
      idKontrakDraf,
    ]);
    const payloadDraf = payloadKontrakTerkirim.find(
      (k) => k.id === idKontrakDraf,
    );
    expect(JSON.stringify(payloadDraf)).not.toContain("Bandung");
    expect(JSON.stringify(payloadDraf)).not.toContain("nilai_sah");

    // Pastikan riwayat pemeriksaan ikut dipindahkan (1 terhubung dataset, 1 File baru dataset_id null)
    expect(pemeriksaanDb.length).toBe(2);
    const periksaBaruCloud = payloadPemeriksaanTerkirim.find(
      (p) => p.id === idPeriksaFileBaru,
    );
    expect(periksaBaruCloud?.dataset_id).toBeNull();
    const periksaDsCloud = payloadPemeriksaanTerkirim.find(
      (p) => p.id === idPeriksaDataset,
    );
    expect(typeof periksaDsCloud?.dataset_id).toBe("string");

    // Pastikan eksperimen mode coba ikut dipindahkan dengan dataset_id benar, tanpa model joblib, dan kelas/matriks target pribadi disamarkan
    expect(eksperimenDb.length).toBe(1);
    const payloadEksCloud = payloadEksperimenTerkirim.find(
      (e) => e.id === idEksperimenCoba,
    )!;
    expect(payloadEksCloud.dataset_id).toBe(cloudV1.id);
    expect(payloadEksCloud.jalur_model).toBeNull();
    const teksEksCloud = JSON.stringify(payloadEksCloud);
    expect(teksEksCloud).not.toContain("Bandung");
    expect(teksEksCloud).not.toContain("Jakarta");
    expect(teksEksCloud).not.toContain('"matriks"');
    expect(teksEksCloud).toContain('"kelas_disamarkan":true');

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
          const req = indexedDB.open("racikdata_lokal");
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(
              [
                "versi_dataset",
                "kontrak_lokal",
                "pemeriksaan_lokal",
                "eksperimen_lokal",
                "model_lokal",
              ],
              "readonly",
            );
            const r1 = tx
              .objectStore("versi_dataset")
              .index("pemilik_proyek")
              .getAll(IDBKeyRange.only([uid, pid]));
            const r2 = tx
              .objectStore("kontrak_lokal")
              .index("pemilik_proyek")
              .getAll(IDBKeyRange.only([uid, pid]));
            const r3 = tx
              .objectStore("pemeriksaan_lokal")
              .index("pemilik_proyek")
              .getAll(IDBKeyRange.only([uid, pid]));
            const r4 = tx
              .objectStore("eksperimen_lokal")
              .index("pemilik_proyek")
              .getAll(IDBKeyRange.only([uid, pid]));
            const r5 = tx
              .objectStore("model_lokal")
              .index("pemilik_proyek")
              .getAll(IDBKeyRange.only([uid, pid]));
            tx.oncomplete = () => {
              db.close();
              resolve(
                r1.result.length +
                  r2.result.length +
                  r3.result.length +
                  r4.result.length +
                  r5.result.length,
              );
            };
            tx.onerror = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        });
      },
      { uid: USER_A.id, pid: proyekMigrasi.id },
    );
    expect(sisaLokalProyek).toBe(0);
  });
});
