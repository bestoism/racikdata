import type { HasilProfil, PratinjauTabel, TipeKolom } from "@/lib/mesin/tipe";

export type AsalData = "unggah" | "manual" | "contoh";

export const PEMILIK_COBA = "coba";

export interface VersiDataset {
  id: string;
  pemilikId: string;
  proyekId: string;
  nomor: number;
  namaFile: string;
  desimal: "." | ",";
  asal: AsalData;
  waktuDibuat: string;
  sha256: string;
  versiMesin: string;
  hashMesin?: string;
  datasetCloudId?: string;
  bytes: ArrayBuffer;
  profil: HasilProfil;
  pratinjau: PratinjauTabel;
  koreksiTipe: Partial<Record<string, TipeKolom>>;
}

export interface CheckpointMigrasi {
  id: string;
  userId: string;
  sumberProyekId: string;
  proyekCloudId: string;
  namaProyek: string;
  deskripsi: string;
  dibuatPada: string;
}

export type KodeGalatPenyimpanan =
  | "tidak_didukung"
  | "diblokir"
  | "penuh"
  | "galat_penyimpanan";

export class GalatPenyimpanan extends Error {
  readonly kode: KodeGalatPenyimpanan;

  constructor(kode: KodeGalatPenyimpanan, pesan: string) {
    super(pesan);
    this.name = "GalatPenyimpanan";
    this.kode = kode;
  }
}

const NAMA_DB = "racikdata_lokal";
const VERSI_DB = 2;
const STORE_VERSI = "versi_dataset";
const STORE_MIGRASI = "migrasi_coba";

function petakanGalatIdb(err: unknown): GalatPenyimpanan {
  if (err instanceof GalatPenyimpanan) {
    return err;
  }

  const nama =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name: unknown }).name)
      : "";
  const pesanAsli =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as { message: unknown }).message)
      : "";

  if (
    nama === "QuotaExceededError" ||
    /quota|penuh|storage full/i.test(pesanAsli)
  ) {
    return new GalatPenyimpanan(
      "penuh",
      "Penyimpanan browser penuh sehingga data gagal disimpan. Hapus data lama di browser ini lalu coba lagi.",
    );
  }

  if (
    nama === "SecurityError" ||
    nama === "InvalidStateError" ||
    nama === "NotAllowedError" ||
    /blocked|diblokir|denied|access/i.test(pesanAsli)
  ) {
    return new GalatPenyimpanan(
      "diblokir",
      "Penyimpanan IndexedDB diblokir oleh browser atau mode privat. Izinkan penyimpanan situs agar data bisa disimpan.",
    );
  }

  return new GalatPenyimpanan(
    "galat_penyimpanan",
    "Gagal mengakses penyimpanan lokal browser. Periksa izin penyimpanan browser lalu coba lagi.",
  );
}

function normalisasiRekaman(rekaman: VersiDataset): VersiDataset {
  return {
    ...rekaman,
    pemilikId: rekaman.pemilikId || PEMILIK_COBA,
    hashMesin: rekaman.hashMesin ?? "",
    koreksiTipe: rekaman.koreksiTipe ?? {},
  };
}

function bukaDatabase(): Promise<IDBDatabase> {
  if (
    typeof window === "undefined" ||
    !("indexedDB" in window) ||
    !window.indexedDB
  ) {
    return Promise.reject(
      new GalatPenyimpanan(
        "tidak_didukung",
        "Browser ini tidak mendukung atau memblokir IndexedDB sehingga data tidak dapat disimpan.",
      ),
    );
  }

  return new Promise((resolve, reject) => {
    let selesai = false;
    const akhiriError = (galat: GalatPenyimpanan) => {
      if (selesai) {
        return;
      }
      selesai = true;
      clearTimeout(batasWaktu);
      reject(galat);
    };

    const batasWaktu = setTimeout(() => {
      akhiriError(
        new GalatPenyimpanan(
          "diblokir",
          "Penyimpanan lokal menunggu terlalu lama karena tab lain masih memakai versi penyimpanan lama. Tutup tab RacikData lain lalu muat ulang halaman ini.",
        ),
      );
    }, 6_000);

    let permintaan: IDBOpenDBRequest;
    try {
      permintaan = window.indexedDB.open(NAMA_DB, VERSI_DB);
    } catch (err) {
      akhiriError(petakanGalatIdb(err));
      return;
    }

    permintaan.onupgradeneeded = () => {
      const db = permintaan.result;
      let store: IDBObjectStore;

      if (!db.objectStoreNames.contains(STORE_VERSI)) {
        store = db.createObjectStore(STORE_VERSI, { keyPath: "id" });
        store.createIndex("proyekId", "proyekId", { unique: false });
        store.createIndex("pemilikId", "pemilikId", { unique: false });
        store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
          unique: false,
        });
      } else {
        store = permintaan.transaction!.objectStore(STORE_VERSI);
        if (!store.indexNames.contains("proyekId")) {
          store.createIndex("proyekId", "proyekId", { unique: false });
        }
        if (!store.indexNames.contains("pemilikId")) {
          store.createIndex("pemilikId", "pemilikId", { unique: false });
        }
        if (!store.indexNames.contains("pemilik_proyek")) {
          store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
            unique: false,
          });
        }

        // Migrasi rekaman v1 (tanpa pemilikId) ke ruang mode coba tanpa mengubah data 0.1.0.
        const reqKursor = store.openCursor();
        reqKursor.onsuccess = () => {
          const kursor = reqKursor.result;
          if (!kursor) {
            return;
          }
          const lama = kursor.value as Partial<VersiDataset>;
          if (!lama.pemilikId) {
            kursor.update({
              ...lama,
              pemilikId: PEMILIK_COBA,
              hashMesin: lama.hashMesin ?? "",
            });
          }
          kursor.continue();
        };
      }

      if (!db.objectStoreNames.contains(STORE_MIGRASI)) {
        db.createObjectStore(STORE_MIGRASI, { keyPath: "id" });
      }
    };

    permintaan.onsuccess = () => {
      if (selesai) {
        permintaan.result.close();
        return;
      }
      selesai = true;
      clearTimeout(batasWaktu);
      const db = permintaan.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };

    permintaan.onerror = () => akhiriError(petakanGalatIdb(permintaan.error));

    permintaan.onblocked = () =>
      akhiriError(
        new GalatPenyimpanan(
          "diblokir",
          "Tab lain masih memakai versi penyimpanan lama. Tutup tab RacikData lain lalu muat ulang halaman ini.",
        ),
      );
  });
}

export async function hitungSha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function daftarVersi(
  pemilikId: string,
  proyekId: string,
): Promise<VersiDataset[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readonly");
      const indeks = tx.objectStore(STORE_VERSI).index("pemilik_proyek");
      const req = indeks.getAll(IDBKeyRange.only([pemilikId, proyekId]));

      req.onsuccess = () => {
        const hasil = (req.result as VersiDataset[])
          .map(normalisasiRekaman)
          .sort((a, b) => a.nomor - b.nomor);
        resolve(hasil);
      };
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function daftarSemuaVersiPemilik(
  pemilikId: string,
): Promise<VersiDataset[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readonly");
      const indeks = tx.objectStore(STORE_VERSI).index("pemilikId");
      const req = indeks.getAll(IDBKeyRange.only(pemilikId));

      req.onsuccess = () => {
        const hasil = (req.result as VersiDataset[])
          .map(normalisasiRekaman)
          .sort((a, b) => a.nomor - b.nomor);
        resolve(hasil);
      };
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function simpanVersiBaru(
  input: Omit<VersiDataset, "id" | "nomor"> & { nomorTetap?: number },
): Promise<VersiDataset> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const indeks = store.index("pemilik_proyek");
      const reqDaftar = indeks.getAll(
        IDBKeyRange.only([input.pemilikId, input.proyekId]),
      );
      let versiBaru: VersiDataset | null = null;

      reqDaftar.onsuccess = () => {
        const lama = reqDaftar.result as VersiDataset[];
        const nomorTertinggi = lama.reduce(
          (maks, item) => (item.nomor > maks ? item.nomor : maks),
          0,
        );
        const nomor = input.nomorTetap ?? nomorTertinggi + 1;
        const { nomorTetap: _diabaikan, ...bersih } = input;
        void _diabaikan;

        versiBaru = {
          ...bersih,
          id: `${input.pemilikId}::${input.proyekId}::v${nomor}::${Date.now()}::${Math.random().toString(16).slice(2, 8)}`,
          nomor,
          hashMesin: input.hashMesin ?? "",
          bytes: input.bytes.slice(0),
        };

        try {
          const reqSimpan = store.add(versiBaru);
          reqSimpan.onerror = () => reject(petakanGalatIdb(reqSimpan.error));
        } catch (err) {
          reject(petakanGalatIdb(err));
        }
      };

      reqDaftar.onerror = () => reject(petakanGalatIdb(reqDaftar.error));
      tx.oncomplete = () => {
        if (versiBaru) {
          resolve(versiBaru);
        } else {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Gagal menyelesaikan penyimpanan versi baru.",
            ),
          );
        }
      };
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function perbaruiKoreksiTipe(
  pemilikId: string,
  idVersi: string,
  koreksiTipe: Partial<Record<string, TipeKolom>>,
): Promise<VersiDataset> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const reqAmbil = store.get(idVersi);
      let terbaru: VersiDataset | null = null;

      reqAmbil.onsuccess = () => {
        const ada = reqAmbil.result as VersiDataset | undefined;
        if (!ada || (ada.pemilikId || PEMILIK_COBA) !== pemilikId) {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Versi data yang ingin diperbarui tidak ditemukan di browser.",
            ),
          );
          return;
        }
        terbaru = normalisasiRekaman({
          ...ada,
          koreksiTipe: { ...koreksiTipe },
        });
        try {
          const reqPut = store.put(terbaru);
          reqPut.onerror = () => reject(petakanGalatIdb(reqPut.error));
        } catch (err) {
          reject(petakanGalatIdb(err));
        }
      };

      reqAmbil.onerror = () => reject(petakanGalatIdb(reqAmbil.error));
      tx.oncomplete = () => {
        if (terbaru) {
          resolve(terbaru);
        } else {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Gagal menyimpan koreksi tipe.",
            ),
          );
        }
      };
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function tandaiDatasetCloudId(
  pemilikId: string,
  idVersi: string,
  datasetCloudId: string,
): Promise<VersiDataset> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const reqAmbil = store.get(idVersi);
      let terbaru: VersiDataset | null = null;

      reqAmbil.onsuccess = () => {
        const ada = reqAmbil.result as VersiDataset | undefined;
        if (!ada || (ada.pemilikId || PEMILIK_COBA) !== pemilikId) {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Versi data tidak ditemukan di browser.",
            ),
          );
          return;
        }
        terbaru = normalisasiRekaman({
          ...ada,
          datasetCloudId,
        });
        const reqPut = store.put(terbaru);
        reqPut.onerror = () => reject(petakanGalatIdb(reqPut.error));
      };

      reqAmbil.onerror = () => reject(petakanGalatIdb(reqAmbil.error));
      tx.oncomplete = () => {
        if (terbaru) {
          resolve(terbaru);
        } else {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Gagal memperbarui tanda sinkronisasi.",
            ),
          );
        }
      };
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function hapusSemuaVersiProyek(
  pemilikId: string,
  proyekId: string,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const indeks = store.index("pemilik_proyek");
      const reqKunci = indeks.getAllKeys(
        IDBKeyRange.only([pemilikId, proyekId]),
      );

      reqKunci.onsuccess = () => {
        for (const kunci of reqKunci.result) {
          store.delete(kunci);
        }
      };

      reqKunci.onerror = () => reject(petakanGalatIdb(reqKunci.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function hapusSemuaDataPemilik(pemilikId: string): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const indeks = store.index("pemilikId");
      const reqKunci = indeks.getAllKeys(IDBKeyRange.only(pemilikId));

      reqKunci.onsuccess = () => {
        for (const kunci of reqKunci.result) {
          store.delete(kunci);
        }
      };

      reqKunci.onerror = () => reject(petakanGalatIdb(reqKunci.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function ambilCheckpointMigrasi(
  userId: string,
  sumberProyekId: string,
): Promise<CheckpointMigrasi | null> {
  const db = await bukaDatabase();
  try {
    return await new Promise<CheckpointMigrasi | null>((resolve, reject) => {
      const tx = db.transaction(STORE_MIGRASI, "readonly");
      const req = tx
        .objectStore(STORE_MIGRASI)
        .get(`${userId}::${sumberProyekId}`);

      req.onsuccess = () =>
        resolve((req.result as CheckpointMigrasi | undefined) ?? null);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function simpanCheckpointMigrasi(
  checkpoint: CheckpointMigrasi,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MIGRASI, "readwrite");
      const req = tx.objectStore(STORE_MIGRASI).put(checkpoint);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function hapusCheckpointMigrasi(
  userId: string,
  sumberProyekId: string,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MIGRASI, "readwrite");
      const req = tx
        .objectStore(STORE_MIGRASI)
        .delete(`${userId}::${sumberProyekId}`);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}
