import type { HasilProfil, PratinjauTabel, TipeKolom } from "@/lib/mesin/tipe";

export type AsalData = "unggah" | "manual" | "contoh";

export interface VersiDataset {
  id: string;
  proyekId: string;
  nomor: number;
  namaFile: string;
  desimal: "." | ",";
  asal: AsalData;
  waktuDibuat: string;
  sha256: string;
  versiMesin: string;
  bytes: ArrayBuffer;
  profil: HasilProfil;
  pratinjau: PratinjauTabel;
  koreksiTipe: Partial<Record<string, TipeKolom>>;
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
const VERSI_DB = 1;
const STORE_VERSI = "versi_dataset";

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

function bukaDatabase(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !("indexedDB" in window) || !window.indexedDB) {
    return Promise.reject(
      new GalatPenyimpanan(
        "tidak_didukung",
        "Browser ini tidak mendukung atau memblokir IndexedDB sehingga data tidak dapat disimpan.",
      ),
    );
  }

  return new Promise((resolve, reject) => {
    let permintaan: IDBOpenDBRequest;
    try {
      permintaan = window.indexedDB.open(NAMA_DB, VERSI_DB);
    } catch (err) {
      reject(petakanGalatIdb(err));
      return;
    }

    permintaan.onupgradeneeded = () => {
      const db = permintaan.result;
      if (!db.objectStoreNames.contains(STORE_VERSI)) {
        const store = db.createObjectStore(STORE_VERSI, { keyPath: "id" });
        store.createIndex("proyekId", "proyekId", { unique: false });
      }
    };

    permintaan.onsuccess = () => resolve(permintaan.result);
    permintaan.onerror = () => reject(petakanGalatIdb(permintaan.error));
    permintaan.onblocked = () =>
      reject(
        new GalatPenyimpanan(
          "diblokir",
          "Penyimpanan lokal sedang terkunci oleh tab lain. Tutup tab lain lalu coba lagi.",
        ),
      );
  });
}

export async function hitungSha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function daftarVersi(proyekId: string): Promise<VersiDataset[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readonly");
      const indeks = tx.objectStore(STORE_VERSI).index("proyekId");
      const req = indeks.getAll(IDBKeyRange.only(proyekId));

      req.onsuccess = () => {
        const hasil = (req.result as VersiDataset[]).sort(
          (a, b) => a.nomor - b.nomor,
        );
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
  input: Omit<VersiDataset, "id" | "nomor">,
): Promise<VersiDataset> {
  const db = await bukaDatabase();
  try {
    return await new Promise<VersiDataset>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const indeks = store.index("proyekId");
      const reqDaftar = indeks.getAll(IDBKeyRange.only(input.proyekId));
      let versiBaru: VersiDataset | null = null;

      reqDaftar.onsuccess = () => {
        const lama = reqDaftar.result as VersiDataset[];
        const nomorTertinggi = lama.reduce(
          (maks, item) => (item.nomor > maks ? item.nomor : maks),
          0,
        );
        const nomor = nomorTertinggi + 1;
        versiBaru = {
          ...input,
          id: `${input.proyekId}-v${nomor}-${Date.now()}`,
          nomor,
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
        if (!ada) {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Versi data yang ingin diperbarui tidak ditemukan di browser.",
            ),
          );
          return;
        }
        terbaru = {
          ...ada,
          koreksiTipe: { ...koreksiTipe },
        };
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

export async function hapusSemuaVersiProyek(proyekId: string): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_VERSI, "readwrite");
      const store = tx.objectStore(STORE_VERSI);
      const indeks = store.index("proyekId");
      const reqKunci = indeks.getAllKeys(IDBKeyRange.only(proyekId));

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
