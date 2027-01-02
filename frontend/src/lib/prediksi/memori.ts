import type { PratinjauTabel, RingkasanPrediksi } from "@/lib/mesin/tipe";

export interface HasilPrediksiMemori {
  pemilikId: string;
  proyekId: string;
  eksperimenId: string;
  eksperimenNama: string;
  jumlahBaris: number;
  pratinjau: PratinjauTabel;
  ringkasan: RingkasanPrediksi;
  csvAman: string;
  dibuatPada: string;
}

// Disimpan HANYA di memori aplikasi (tidak memakai sessionStorage/localStorage/IndexedDB/Supabase).
// Hilang otomatis saat halaman dimuat ulang, keluar akun, ganti akun, atau ganti eksperimen.
let cachePrediksiTerakhir: HasilPrediksiMemori | null = null;

export function simpanHasilPrediksiMemori(data: HasilPrediksiMemori): void {
  cachePrediksiTerakhir = data;
}

export function ambilHasilPrediksiMemori(
  pemilikId: string,
  proyekId: string,
  eksperimenId?: string,
): HasilPrediksiMemori | null {
  if (!cachePrediksiTerakhir) {
    return null;
  }
  if (
    cachePrediksiTerakhir.pemilikId !== pemilikId ||
    cachePrediksiTerakhir.proyekId !== proyekId
  ) {
    return null;
  }
  if (eksperimenId && cachePrediksiTerakhir.eksperimenId !== eksperimenId) {
    return null;
  }
  return cachePrediksiTerakhir;
}

export function hapusHasilPrediksiMemori(): void {
  cachePrediksiTerakhir = null;
}
