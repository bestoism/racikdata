// Satu sumber versi awal untuk tampilan UI, disuntik dari public/racik-mesin-manifest.json
// yang dibaca dari mesin/racik_mesin/__init__.py saat pengemasan.
// Untuk catatan eksperimen dan penyimpanan, selalu pakai versi aktual yang dikembalikan worker.
export const VERSI_MESIN_AWAL =
  process.env.NEXT_PUBLIC_VERSI_MESIN?.trim() || "0.0.0";
