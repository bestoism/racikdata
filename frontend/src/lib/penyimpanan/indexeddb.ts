import {
  sanitasiKontrakUntukSimpan,
  sanitasiTemuanUntukSimpan,
} from "@/lib/kontrak/validasi";
import type {
  HasilLatih,
  HasilProfil,
  KonfigurasiLatih,
  KontrakData,
  LangkahResep,
  PratinjauTabel,
  TemuanKontrak,
  TipeKolom,
  TugasModel,
} from "@/lib/mesin/tipe";

export type AsalData = "unggah" | "manual" | "contoh" | "bersihkan";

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
  indukId?: string | null;
  resep?: LangkahResep[];
  calonCloudId?: string;
  datasetCloudId?: string;
  bytes: ArrayBuffer;
  profil: HasilProfil;
  pratinjau: PratinjauTabel;
  koreksiTipe: Partial<Record<string, TipeKolom>>;
}

export interface KontrakRekaman {
  id: string;
  pemilikId: string;
  proyekId: string;
  nama: string;
  versi: string;
  status: "draf" | "aktif" | "usang";
  isi: KontrakData;
  catatan: string;
  dibuat: string;
  kontrakIndukId?: string;
}

export interface PemeriksaanRekaman {
  id: string;
  pemilikId: string;
  proyekId: string;
  kontrakId: string;
  kontrakNama: string;
  kontrakVersi: string;
  datasetId: string | null;
  datasetSha256: string | null;
  namaBerkas: string | null;
  jumlahBaris: number;
  kolomDiabaikan: string[];
  sumber: "web" | "api";
  status: "lolos" | "peringatan" | "ditolak";
  temuan: TemuanKontrak[];
  dibuat: string;
}

export interface StatusKontrakVersi {
  status: "lolos" | "peringatan" | "ditolak";
  usang: boolean;
  alasanUsang?: string;
  pemeriksaan: PemeriksaanRekaman;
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

export type StatusKontrakEksperimen =
  | "lolos"
  | "peringatan"
  | "ditolak"
  | "usang"
  | "belum_diperiksa"
  | "tidak_ada";

export interface EksperimenRekaman {
  id: string;
  pemilikId: string;
  proyekId: string;
  nama: string;
  tugas: TugasModel;
  target: string;
  datasetId: string;
  datasetCloudId?: string | null;
  datasetVersi: number;
  datasetNama: string;
  datasetSha256: string;
  datasetDesimal?: "." | ",";
  kontrakId?: string | null;
  kontrakNama: string | null;
  kontrakVersi: string | null;
  kontrakStatus: StatusKontrakEksperimen;
  versiMesin: string;
  hashMesin: string;
  algoritma: string[];
  konfigurasi: KonfigurasiLatih & { acak: number };
  kolomBocorDipakai: string[];
  hasil: HasilLatih;
  modelTersimpan: boolean;
  modelUkuranByte: number | null;
  modelGalat?: string;
  tersinkronCloud: boolean;
  dibuat: string;
}

export interface ModelLokalRekaman {
  id: string; // sama dengan eksperimenId
  pemilikId: string;
  proyekId: string;
  eksperimenId: string;
  datasetId: string;
  versiMesin: string;
  ukuranByte: number;
  sha256?: string;
  bytes: ArrayBuffer;
  dibuat: string;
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
const VERSI_DB = 4;
const STORE_VERSI = "versi_dataset";
const STORE_MIGRASI = "migrasi_coba";
const STORE_KONTRAK = "kontrak_lokal";
const STORE_PEMERIKSAAN = "pemeriksaan_lokal";
const STORE_EKSPERIMEN = "eksperimen_lokal";
const STORE_MODEL = "model_lokal";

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
    indukId: rekaman.indukId ?? null,
    resep: Array.isArray(rekaman.resep) ? rekaman.resep : [],
    koreksiTipe: rekaman.koreksiTipe ?? {},
  };
}

function buatStoreDenganIndeksPemilikProyek(
  db: IDBDatabase,
  tx: IDBTransaction,
  namaStore: string,
): void {
  if (!db.objectStoreNames.contains(namaStore)) {
    const store = db.createObjectStore(namaStore, { keyPath: "id" });
    store.createIndex("pemilikId", "pemilikId", { unique: false });
    store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
      unique: false,
    });
    return;
  }
  const store = tx.objectStore(namaStore);
  if (!store.indexNames.contains("pemilikId")) {
    store.createIndex("pemilikId", "pemilikId", { unique: false });
  }
  if (!store.indexNames.contains("pemilik_proyek")) {
    store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
      unique: false,
    });
  }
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
      const tx = permintaan.transaction!;

      if (!db.objectStoreNames.contains(STORE_VERSI)) {
        const store = db.createObjectStore(STORE_VERSI, { keyPath: "id" });
        store.createIndex("proyekId", "proyekId", { unique: false });
        store.createIndex("pemilikId", "pemilikId", { unique: false });
        store.createIndex("pemilik_proyek", ["pemilikId", "proyekId"], {
          unique: false,
        });
      } else {
        const store = tx.objectStore(STORE_VERSI);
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

      buatStoreDenganIndeksPemilikProyek(db, tx, STORE_KONTRAK);
      buatStoreDenganIndeksPemilikProyek(db, tx, STORE_PEMERIKSAAN);
      buatStoreDenganIndeksPemilikProyek(db, tx, STORE_EKSPERIMEN);
      buatStoreDenganIndeksPemilikProyek(db, tx, STORE_MODEL);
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
          indukId: input.indukId ?? null,
          resep: Array.isArray(input.resep) ? input.resep : [],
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

export async function hitungDampakHapusVersi(
  pemilikId: string,
  proyekId: string,
  idVersi: string,
  datasetCloudId?: string,
): Promise<{ jumlahEksperimen: number; jumlahModel: number }> {
  const db = await bukaDatabase();
  try {
    return await new Promise<{ jumlahEksperimen: number; jumlahModel: number }>(
      (resolve, reject) => {
        const tx = db.transaction([STORE_EKSPERIMEN, STORE_MODEL], "readonly");
        const reqEks = tx
          .objectStore(STORE_EKSPERIMEN)
          .index("pemilik_proyek")
          .getAll(IDBKeyRange.only([pemilikId, proyekId]));
        const reqMod = tx
          .objectStore(STORE_MODEL)
          .index("pemilik_proyek")
          .getAll(IDBKeyRange.only([pemilikId, proyekId]));

        let jumlahEksperimen = 0;
        let jumlahModel = 0;
        const idTerkait = new Set<string>([idVersi]);
        if (datasetCloudId) {
          idTerkait.add(datasetCloudId);
        }

        const eksperimenIds = new Set<string>();
        reqEks.onsuccess = () => {
          const daftar = reqEks.result as EksperimenRekaman[];
          for (const e of daftar) {
            if (
              idTerkait.has(e.datasetId) ||
              (e.datasetCloudId && idTerkait.has(e.datasetCloudId))
            ) {
              jumlahEksperimen += 1;
              eksperimenIds.add(e.id);
            }
          }
        };
        reqMod.onsuccess = () => {
          const daftar = reqMod.result as ModelLokalRekaman[];
          for (const m of daftar) {
            if (
              idTerkait.has(m.datasetId) ||
              eksperimenIds.has(m.eksperimenId)
            ) {
              jumlahModel += 1;
            }
          }
        };

        tx.oncomplete = () => resolve({ jumlahEksperimen, jumlahModel });
        tx.onerror = () => reject(petakanGalatIdb(tx.error));
        tx.onabort = () => reject(petakanGalatIdb(tx.error));
      },
    );
  } finally {
    db.close();
  }
}

export async function hapusVersiTunggalLokal(
  pemilikId: string,
  proyekId: string,
  idVersi: string,
  datasetCloudId?: string,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [STORE_VERSI, STORE_EKSPERIMEN, STORE_MODEL],
        "readwrite",
      );
      const storeVersi = tx.objectStore(STORE_VERSI);
      const storeEks = tx.objectStore(STORE_EKSPERIMEN);
      const storeMod = tx.objectStore(STORE_MODEL);

      const reqDaftar = storeVersi
        .index("pemilik_proyek")
        .getAll(IDBKeyRange.only([pemilikId, proyekId]));

      reqDaftar.onsuccess = () => {
        const semua = (reqDaftar.result as VersiDataset[]).map(
          normalisasiRekaman,
        );
        const adaTurunan = semua.some((v) => v.indukId === idVersi);
        if (adaTurunan) {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Versi ini tidak bisa dihapus karena masih dipakai sebagai induk oleh versi hasil pembersihan lain. Hapus versi turunannya terlebih dahulu.",
            ),
          );
          tx.abort();
          return;
        }
        storeVersi.delete(idVersi);

        const idTerkait = new Set<string>([idVersi]);
        if (datasetCloudId) {
          idTerkait.add(datasetCloudId);
        }

        const reqEks = storeEks
          .index("pemilik_proyek")
          .getAll(IDBKeyRange.only([pemilikId, proyekId]));
        reqEks.onsuccess = () => {
          const daftarEks = reqEks.result as EksperimenRekaman[];
          const hapusEksIds = new Set<string>();
          for (const e of daftarEks) {
            if (
              idTerkait.has(e.datasetId) ||
              (e.datasetCloudId && idTerkait.has(e.datasetCloudId))
            ) {
              hapusEksIds.add(e.id);
              storeEks.delete(e.id);
            }
          }

          const reqMod = storeMod
            .index("pemilik_proyek")
            .getAll(IDBKeyRange.only([pemilikId, proyekId]));
          reqMod.onsuccess = () => {
            const daftarMod = reqMod.result as ModelLokalRekaman[];
            for (const m of daftarMod) {
              if (
                idTerkait.has(m.datasetId) ||
                hapusEksIds.has(m.eksperimenId)
              ) {
                storeMod.delete(m.id);
              }
            }
          };
        };
      };
      reqDaftar.onerror = () => reject(petakanGalatIdb(reqDaftar.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

// --- Kontrak lokal (mode coba & salinan akun) ---

export async function daftarKontrakLokal(
  pemilikId: string,
  proyekId: string,
): Promise<KontrakRekaman[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<KontrakRekaman[]>((resolve, reject) => {
      const tx = db.transaction(STORE_KONTRAK, "readonly");
      const idx = tx.objectStore(STORE_KONTRAK).index("pemilik_proyek");
      const req = idx.getAll(IDBKeyRange.only([pemilikId, proyekId]));

      req.onsuccess = () => {
        const hasil = (req.result as KontrakRekaman[]).sort((a, b) =>
          b.dibuat.localeCompare(a.dibuat),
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

export async function simpanDrafKontrakLokal(input: {
  id?: string;
  pemilikId: string;
  proyekId: string;
  nama: string;
  versi: string;
  isi: KontrakData;
  catatan?: string;
  kontrakIndukId?: string;
}): Promise<KontrakRekaman> {
  const db = await bukaDatabase();
  const isiBersih = sanitasiKontrakUntukSimpan({
    ...input.isi,
    nama: input.nama.trim(),
    versi: input.versi.trim(),
    status: "draf",
  });

  try {
    return await new Promise<KontrakRekaman>((resolve, reject) => {
      const tx = db.transaction(STORE_KONTRAK, "readwrite");
      const store = tx.objectStore(STORE_KONTRAK);
      const idx = store.index("pemilik_proyek");
      const reqSemua = idx.getAll(
        IDBKeyRange.only([input.pemilikId, input.proyekId]),
      );
      let tersimpan: KontrakRekaman | null = null;

      reqSemua.onsuccess = () => {
        const semua = reqSemua.result as KontrakRekaman[];
        const ada = input.id ? semua.find((k) => k.id === input.id) : undefined;
        if (ada && ada.status !== "draf") {
          reject(
            new Error(
              "Kontrak yang sudah aktif tidak bisa diubah. Buat versi baru.",
            ),
          );
          return;
        }

        const kembar = semua.find(
          (k) =>
            k.id !== input.id &&
            k.nama === isiBersih.nama &&
            k.versi === isiBersih.versi,
        );
        if (kembar) {
          reject(
            new Error(
              `Nomor versi ${isiBersih.versi} sudah ada untuk kontrak ${isiBersih.nama}.`,
            ),
          );
          return;
        }

        tersimpan = {
          id: input.id ?? crypto.randomUUID(),
          pemilikId: input.pemilikId,
          proyekId: input.proyekId,
          nama: isiBersih.nama,
          versi: isiBersih.versi,
          status: "draf",
          isi: isiBersih,
          catatan: (input.catatan ?? "").trim().slice(0, 1000),
          dibuat: ada?.dibuat ?? new Date().toISOString(),
          kontrakIndukId: input.kontrakIndukId ?? ada?.kontrakIndukId,
        };

        const reqPut = store.put(tersimpan);
        reqPut.onerror = () => reject(petakanGalatIdb(reqPut.error));
      };

      reqSemua.onerror = () => reject(petakanGalatIdb(reqSemua.error));
      tx.oncomplete = () => {
        if (tersimpan) {
          resolve(tersimpan);
        } else {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Gagal menyimpan draf kontrak.",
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

export async function salinKontrakLangsungLokal(
  rekaman: KontrakRekaman,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KONTRAK, "readwrite");
      const req = tx.objectStore(STORE_KONTRAK).put({
        ...rekaman,
        isi: sanitasiKontrakUntukSimpan({
          ...rekaman.isi,
          status: rekaman.status,
        }),
      });
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function aktifkanKontrakLokal(
  pemilikId: string,
  proyekId: string,
  kontrakId: string,
): Promise<KontrakRekaman> {
  const db = await bukaDatabase();
  try {
    return await new Promise<KontrakRekaman>((resolve, reject) => {
      const tx = db.transaction(STORE_KONTRAK, "readwrite");
      const store = tx.objectStore(STORE_KONTRAK);
      const idx = store.index("pemilik_proyek");
      const reqSemua = idx.getAll(IDBKeyRange.only([pemilikId, proyekId]));
      let aktifBaru: KontrakRekaman | null = null;

      reqSemua.onsuccess = () => {
        const semua = reqSemua.result as KontrakRekaman[];
        const target = semua.find(
          (k) => k.id === kontrakId && k.status === "draf",
        );
        if (!target) {
          reject(new Error("Draf kontrak tidak ditemukan."));
          return;
        }

        for (const item of semua) {
          if (item.nama === target.nama && item.status === "aktif") {
            const usang: KontrakRekaman = {
              ...item,
              status: "usang",
              isi: { ...item.isi, status: "usang" },
            };
            store.put(usang);
          }
        }

        aktifBaru = {
          ...target,
          status: "aktif",
          isi: sanitasiKontrakUntukSimpan({ ...target.isi, status: "aktif" }),
        };
        store.put(aktifBaru);
      };

      reqSemua.onerror = () => reject(petakanGalatIdb(reqSemua.error));
      tx.oncomplete = () => {
        if (aktifBaru) {
          resolve(aktifBaru);
        } else {
          reject(
            new GalatPenyimpanan(
              "galat_penyimpanan",
              "Gagal mengaktifkan kontrak di browser.",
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

// --- Riwayat pemeriksaan lokal (tanpa isi sel) ---

export async function daftarPemeriksaanLokal(
  pemilikId: string,
  proyekId: string,
): Promise<PemeriksaanRekaman[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<PemeriksaanRekaman[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PEMERIKSAAN, "readonly");
      const idx = tx.objectStore(STORE_PEMERIKSAAN).index("pemilik_proyek");
      const req = idx.getAll(IDBKeyRange.only([pemilikId, proyekId]));

      req.onsuccess = () => {
        const hasil = (req.result as PemeriksaanRekaman[]).sort((a, b) =>
          b.dibuat.localeCompare(a.dibuat),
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

export async function simpanPemeriksaanLokal(
  input: Omit<PemeriksaanRekaman, "id" | "dibuat"> & {
    id?: string;
    dibuat?: string;
  },
): Promise<PemeriksaanRekaman> {
  const db = await bukaDatabase();
  const rekaman: PemeriksaanRekaman = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    dibuat: input.dibuat ?? new Date().toISOString(),
    temuan: sanitasiTemuanUntukSimpan(input.temuan),
    kolomDiabaikan: [...input.kolomDiabaikan],
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PEMERIKSAAN, "readwrite");
      const req = tx.objectStore(STORE_PEMERIKSAAN).put(rekaman);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
    return rekaman;
  } finally {
    db.close();
  }
}

export function hitungStatusKontrakVersi(
  versi: VersiDataset | null,
  kontrakAktif: KontrakRekaman | null,
  riwayat: PemeriksaanRekaman[],
): StatusKontrakVersi | null {
  if (!versi || !kontrakAktif) {
    return null;
  }

  const kandidatDatasetIds = new Set<string>([versi.id]);
  if (versi.datasetCloudId) {
    kandidatDatasetIds.add(versi.datasetCloudId);
  }

  // Hanya pemeriksaan untuk versi data (bukan "File baru" yang datasetId === null).
  const untukVersiIni = riwayat
    .filter(
      (r) =>
        r.datasetId !== null &&
        kandidatDatasetIds.has(r.datasetId) &&
        (r.datasetSha256 === null || r.datasetSha256 === versi.sha256),
    )
    .sort((a, b) => b.dibuat.localeCompare(a.dibuat));

  const cocokKontrakAktif = untukVersiIni.find(
    (r) => r.kontrakId === kontrakAktif.id,
  );
  if (cocokKontrakAktif) {
    return {
      status: cocokKontrakAktif.status,
      usang: false,
      pemeriksaan: cocokKontrakAktif,
    };
  }

  if (untukVersiIni.length > 0) {
    return {
      status: untukVersiIni[0].status,
      usang: true,
      alasanUsang: `Kontrak aktif sudah berubah ke versi ${kontrakAktif.versi}. Periksa ulang data ini.`,
      pemeriksaan: untukVersiIni[0],
    };
  }

  // Versi data baru yang belum pernah diperiksa tidak boleh mewarisi status dari versi induk atau versi lain.
  return null;
}

// --- Eksperimen & Model Joblib lokal ---

export async function daftarEksperimenLokal(
  pemilikId: string,
  proyekId: string,
): Promise<EksperimenRekaman[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<EksperimenRekaman[]>((resolve, reject) => {
      const tx = db.transaction(STORE_EKSPERIMEN, "readonly");
      const req = tx
        .objectStore(STORE_EKSPERIMEN)
        .index("pemilik_proyek")
        .getAll(IDBKeyRange.only([pemilikId, proyekId]));
      req.onsuccess = () => {
        const hasil = (req.result as EksperimenRekaman[]).sort((a, b) =>
          b.dibuat.localeCompare(a.dibuat),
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

export async function simpanEksperimenLokal(
  rekaman: EksperimenRekaman,
): Promise<EksperimenRekaman> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_EKSPERIMEN, "readwrite");
      const req = tx.objectStore(STORE_EKSPERIMEN).put(rekaman);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
    return rekaman;
  } finally {
    db.close();
  }
}

export async function simpanModelLokal(
  rekaman: Omit<ModelLokalRekaman, "id" | "ukuranByte">,
): Promise<ModelLokalRekaman> {
  const lengkap: ModelLokalRekaman = {
    ...rekaman,
    id: rekaman.eksperimenId,
    ukuranByte: rekaman.bytes.byteLength,
    bytes: rekaman.bytes.slice(0),
  };
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MODEL, "readwrite");
      const req = tx.objectStore(STORE_MODEL).put(lengkap);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(petakanGalatIdb(tx.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
    return lengkap;
  } finally {
    db.close();
  }
}

export async function daftarModelLokal(
  pemilikId: string,
  proyekId: string,
): Promise<ModelLokalRekaman[]> {
  const db = await bukaDatabase();
  try {
    return await new Promise<ModelLokalRekaman[]>((resolve, reject) => {
      const tx = db.transaction(STORE_MODEL, "readonly");
      const req = tx
        .objectStore(STORE_MODEL)
        .index("pemilik_proyek")
        .getAll(IDBKeyRange.only([pemilikId, proyekId]));
      req.onsuccess = () => resolve(req.result as ModelLokalRekaman[]);
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

export async function ambilModelLokal(
  pemilikId: string,
  eksperimenId: string,
): Promise<ModelLokalRekaman | null> {
  const db = await bukaDatabase();
  try {
    return await new Promise<ModelLokalRekaman | null>((resolve, reject) => {
      const tx = db.transaction(STORE_MODEL, "readonly");
      const req = tx.objectStore(STORE_MODEL).get(eksperimenId);
      req.onsuccess = () => {
        const hasil = req.result as ModelLokalRekaman | undefined;
        if (!hasil || hasil.pemilikId !== pemilikId) {
          resolve(null);
          return;
        }
        resolve(hasil);
      };
      req.onerror = () => reject(petakanGalatIdb(req.error));
      tx.onabort = () => reject(petakanGalatIdb(tx.error));
    });
  } finally {
    db.close();
  }
}

// --- Hapus & checkpoint migrasi ---

export async function hapusSemuaVersiProyek(
  pemilikId: string,
  proyekId: string,
): Promise<void> {
  const db = await bukaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const semuaStore = [
        STORE_VERSI,
        STORE_KONTRAK,
        STORE_PEMERIKSAAN,
        STORE_EKSPERIMEN,
        STORE_MODEL,
      ];
      const tx = db.transaction(semuaStore, "readwrite");

      for (const namaStore of semuaStore) {
        const store = tx.objectStore(namaStore);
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
      }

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
      const semuaStore = [
        STORE_VERSI,
        STORE_KONTRAK,
        STORE_PEMERIKSAAN,
        STORE_EKSPERIMEN,
        STORE_MODEL,
      ];
      const tx = db.transaction(semuaStore, "readwrite");

      for (const namaStore of semuaStore) {
        const store = tx.objectStore(namaStore);
        const indeks = store.index("pemilikId");
        const reqKunci = indeks.getAllKeys(IDBKeyRange.only(pemilikId));
        reqKunci.onsuccess = () => {
          for (const kunci of reqKunci.result) {
            store.delete(kunci);
          }
        };
        reqKunci.onerror = () => reject(petakanGalatIdb(reqKunci.error));
      }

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
