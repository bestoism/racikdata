export type AksiWorker =
  | "muat"
  | "baca"
  | "profil"
  | "usulkanKontrak"
  | "periksaKontrak"
  | "bandingkanKontrak"
  | "validasiPola"
  | "sarankanResep"
  | "terapkanResep"
  | "sarankanLatihan"
  | "cekKebocoran"
  | "latih"
  | "muatModel"
  | "prediksi"
  | "ekspor";

export type KodeGalatMesin =
  | "data_tidak_sah"
  | "dibatalkan"
  | "belum_tersedia"
  | "belum_dimuat"
  | "data_belum_dibaca"
  | "model_belum_dilatih"
  | "data_ditolak"
  | "file_terlalu_besar"
  | "gagal_muat_pyodide"
  | "galat_mesin";

export interface ProgresWorker {
  tahap: string;
  pesan: string;
  selesai?: number;
  total?: number;
  algoritma?: string;
}

export interface GalatWorker {
  kode: KodeGalatMesin;
  pesan: string;
}

export interface PermintaanWorker<TIsi = unknown> {
  id: string;
  aksi: AksiWorker;
  isi?: TIsi;
}

export type BalasanWorker<THasil = unknown> =
  | {
      id: string;
      jenis: "progres";
      isi: ProgresWorker;
    }
  | {
      id: string;
      jenis: "hasil";
      isi: THasil;
    }
  | {
      id: string;
      jenis: "galat";
      isi: GalatWorker;
    };

export interface VersiPustaka {
  pyodide: string;
  pandas: string;
  scikit_learn: string;
  joblib: string;
  racik_mesin: string;
  hash_mesin: string;
}

export interface HasilMuat {
  versi: VersiPustaka;
  waktu_muat_ms: number;
}

export interface IsiBaca {
  buffer: ArrayBuffer;
  desimal?: "." | ",";
}

export type NilaiSel = string | number | boolean | null;

export interface PratinjauTabel {
  kolom: string[];
  baris: NilaiSel[][];
  total_baris: number;
}

export interface HasilBaca {
  baris: number;
  jumlah_kolom: number;
  kolom: string[];
  pratinjau: PratinjauTabel;
}

export const DAFTAR_TIPE_KOLOM = [
  "teks",
  "bilangan_bulat",
  "desimal",
  "tanggal",
  "boolean",
  "kategori",
] as const;

export type TipeKolom = (typeof DAFTAR_TIPE_KOLOM)[number];

export interface ProfilKolom {
  nama: string;
  tipe: TipeKolom;
  kosong: number;
  kosong_persen: number;
  unik: number;
  min?: number;
  maks?: number;
  rata_rata?: number;
  median?: number;
  pencilan?: number;
  teratas?: Record<string, number>;
}

export interface HasilProfil {
  baris: number;
  jumlah_kolom: number;
  duplikat: number;
  kolom: ProfilKolom[];
}

export interface AturanKolom {
  nama: string;
  tipe: TipeKolom;
  wajib: boolean;
  unik: boolean;
  data_pribadi: boolean;
  tingkat: "tolak" | "peringatan";
  nilai_sah?: string[];
  min?: number;
  maks?: number;
  pola?: string;
}

export interface KontrakData {
  nama: string;
  versi: string;
  status: "draf" | "aktif" | "usang";
  tabel: {
    min_baris: number;
  };
  kolom: AturanKolom[];
}

export interface TemuanKontrak {
  kolom: string | null;
  aturan: string;
  jumlah: number;
  contoh_baris: number[];
  tingkat: "tolak" | "peringatan";
  pesan: string;
}

export interface HasilPeriksaKontrak {
  status: "lolos" | "peringatan" | "ditolak";
  temuan: TemuanKontrak[];
  jumlah_baris: number;
  kolom_diabaikan?: string[];
}

export interface HasilBandingkanKontrak {
  merusak: string[];
  aman: string[];
  versi_usulan: string;
}

export interface HasilValidasiPola {
  sah: boolean;
  pesan?: string;
}

export type KolomTargetResep = string | string[] | null;

export type FormatTanggalResep = "iso" | "hari_dulu" | "bulan_dulu";

export type TipeUbahResep =
  | "bilangan_bulat"
  | "desimal"
  | "tanggal"
  | "boolean";

export type LangkahResep =
  | {
      jenis: "rapikan_spasi";
      kolom: KolomTargetResep;
    }
  | {
      jenis: "ubah_tipe";
      kolom: KolomTargetResep;
      ke: TipeUbahResep;
      desimal?: "." | ",";
      format?: FormatTanggalResep;
    }
  | {
      jenis: "isi_kosong";
      kolom: KolomTargetResep;
      nilai?: string;
      desimal?: "." | ",";
      nilai_disamarkan?: true;
    }
  | {
      jenis: "hapus_baris_kosong";
      kolom: KolomTargetResep;
    }
  | {
      jenis: "hapus_duplikat";
      kolom: KolomTargetResep;
    }
  | {
      jenis: "seragamkan";
      kolom: KolomTargetResep;
      peta?: Record<string, string>;
      peta_disamarkan?: true;
      jumlah_pasangan?: number;
    };

export interface SaranResep {
  langkah: LangkahResep;
  alasan: string;
  jumlah: number;
}

export interface LaporanLangkahResep {
  langkah: number;
  jenis: LangkahResep["jenis"];
  sel_berubah: number;
  baris_dihapus: number;
  gagal: number;
  contoh_berubah: number[];
  contoh_dihapus: number[];
  contoh_gagal: number[];
}

export type ModeTerapkanResep = "pratinjau" | "simpan";

export interface HasilTerapkanResep {
  mode: ModeTerapkanResep;
  laporan: LaporanLangkahResep[];
  baris: number;
  jumlah_kolom: number;
  kolom: string[];
  sama_dengan_awal: boolean;
  profil: HasilProfil;
  pratinjau: PratinjauTabel;
  csv_bytes?: ArrayBuffer;
}

export interface TemuanKebocoran {
  kolom: string | null;
  jenis: "mirip_id" | "terlalu_sempurna" | "duplikat";
  skor?: number;
  jumlah?: number;
  pesan: string;
}

export type TugasModel = "klasifikasi" | "regresi";

export interface KonfigurasiLatih {
  split?: "acak" | "grup" | "waktu";
  porsi_uji?: number;
  lipatan?: number;
  buang?: string[];
  kolom_grup?: string;
  kolom_waktu?: string;
}

export interface SaranBuangKolom {
  kolom: string;
  alasan: string;
}

export interface SaranLatihan {
  tugas: TugasModel;
  alasan: string;
  temuan: TemuanKebocoran[];
  buang: SaranBuangKolom[];
}

export interface OpsiLatih {
  target: string;
  tugas: TugasModel;
  algoritma: string[];
  cfg?: KonfigurasiLatih;
  status_kontrak?: "lolos" | "peringatan" | "ditolak" | "usang" | "belum_diperiksa" | "tidak_ada";
}

export interface SkorAlgoritma {
  algoritma: string;
  rata_rata: number;
  simpangan: number;
}

export interface HasilLatih {
  tugas: TugasModel;
  peringatan?: string[];
  target: string;
  metrik: "f1_makro" | "mae";
  papan: SkorAlgoritma[];
  pemenang: string;
  uji: Record<string, number>;
  uji_dasar: Record<string, number>;
  baris: {
    latih: number;
    uji: number;
    target_kosong: number;
  };
  fitur: string[];
  konfigurasi: KonfigurasiLatih & { acak: number };
  penting: Array<{ fitur: string; nilai: number }>;
  kelas?: string[];
  matriks?: number[][];
}

export type BidangFormPrediksi =
  | {
      nama: string;
      jenis: "angka";
      bawaan: number;
    }
  | {
      nama: string;
      jenis: "kategori";
      pilihan: string[];
    };

export interface HasilMuatModel {
  eksperimen_id: string;
  fitur: string[];
  form: BidangFormPrediksi[];
  versi_pustaka: Record<string, string>;
}

export interface OpsiPrediksi {
  eksperimen_id?: string;
  tugas?: TugasModel;
  buffer?: ArrayBuffer;
  desimal?: "." | ",";
  baris?: Record<string, unknown>[];
  kontrak?: KontrakData;
  abaikan_kolom?: string[];
}

export type RingkasanPrediksi =
  | {
      jenis: "klasifikasi";
      hitung: Record<string, number>;
    }
  | {
      jenis: "regresi";
      min: number;
      median: number;
      maks: number;
      rata_rata: number;
    };

export type HasilPrediksi =
  | {
      ditolak: true;
      status: "ditolak";
      temuan: TemuanKontrak[];
      jumlah_baris: number;
      kolom_diabaikan: string[];
    }
  | {
      ditolak: false;
      status: "lolos" | "peringatan" | "tanpa_kontrak";
      temuan: TemuanKontrak[];
      jumlah_baris: number;
      prediksi: Array<string | number>;
      pratinjau: PratinjauTabel;
      ringkasan: RingkasanPrediksi;
      csv_aman: string;
      kolom_diabaikan: string[];
    };

export interface InfoKartuModel {
  nama: string;
  data_nama: string;
  data_versi: number;
  data_sha256: string;
  kontrak: string | null;
  kontrak_status: string;
  dibuat: string;
  kolom_bocor: string[];
}

export type OpsiEkspor =
  | { jenis: "csv" }
  | {
      jenis: "notebook";
      nama_file: string;
      target: string;
      tugas: TugasModel;
      algoritma: string[];
      cfg: KonfigurasiLatih;
      desimal?: "." | ",";
    }
  | { jenis: "odcs"; kontrak: KontrakData; id_kontrak: string }
  | { jenis: "model" }
  | {
      jenis: "kartu_model";
      hasil: HasilLatih;
      info: InfoKartuModel;
      pustaka?: Record<string, string>;
    }
  | {
      jenis: "paket";
      hasil: HasilLatih;
      info: InfoKartuModel;
      model_bytes: ArrayBuffer;
      notebook_opsi: {
        nama_file: string;
        target: string;
        tugas: TugasModel;
        algoritma: string[];
        cfg: KonfigurasiLatih;
        desimal?: "." | ",";
      };
      desimal?: "." | ",";
      data?: { nama: string; bytes: ArrayBuffer };
    };

export type HasilEkspor =
  | { jenis: "csv"; teks: string }
  | { jenis: "notebook"; teks: string }
  | { jenis: "odcs"; data: Record<string, unknown> }
  | { jenis: "model"; buffer: ArrayBuffer }
  | { jenis: "kartu_model"; html: string }
  | { jenis: "paket"; buffer: ArrayBuffer };

export class GalatMesin extends Error {
  readonly kode: KodeGalatMesin;

  constructor(kode: KodeGalatMesin, pesan: string) {
    super(pesan);
    this.name = "GalatMesin";
    this.kode = kode;
  }
}
