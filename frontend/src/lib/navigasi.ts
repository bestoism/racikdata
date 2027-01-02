export type KunciIkon =
  | "daftar"
  | "beranda"
  | "data"
  | "kontrak"
  | "bersihkan"
  | "jelajahi"
  | "tanya"
  | "model"
  | "label"
  | "klaster"
  | "prediksi"
  | "unduh"
  | "api"
  | "pengaturan";

export interface ItemMenu {
  label: string;
  href: string;
  ikon: KunciIkon;
}

export interface KelompokMenu {
  judul: string;
  item: ItemMenu[];
}

export const JALUR_IKON: Record<KunciIkon, string> = {
  daftar: "M2 3h12M2 8h12M2 13h12",
  beranda: "M2 8l6-6 6 6v6H2z",
  data: "M2 3h12v10H2zM2 7h12M6 3v10",
  kontrak: "M4 1h6l3 3v11H4zM6 8l2 2 3-4",
  bersihkan: "M2 13l7-7M8 3l5 5M11 1l1 2 2 1-2 1-1 2",
  jelajahi: "M2 14V8M6 14V3M10 14V6M14 14V1",
  tanya: "M2 2h12v9H7l-3 3v-3H2z",
  model: "M8 1l6 4v6l-6 4-6-4V5z",
  label: "M2 2h6l6 6-6 6-6-6zM5 5h.1",
  klaster: "M4 4h.1M12 4h.1M8 12h.1M4 7h.1M11 7h.1M6 13h.1",
  prediksi: "M2 8h10M8 4l4 4-4 4",
  unduh: "M8 1v9M4 7l4 4 4-4M2 14h12",
  api: "M5 4L1 8l4 4M11 4l4 4-4 4",
  pengaturan: "M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M7 10v4",
};

export function ambilIdProyekAktif(pathname: string): string {
  const cocok = /^\/proyek\/([^/]+)/.exec(pathname);
  return cocok ? cocok[1] : "awal";
}

export function buatKelompokMenu(idProyek: string): KelompokMenu[] {
  const dasar = `/proyek/${idProyek}`;
  return [
    {
      judul: "Proyek",
      item: [
        { label: "Daftar proyek", href: "/proyek", ikon: "daftar" },
        { label: "Beranda", href: dasar, ikon: "beranda" },
        { label: "Data", href: `${dasar}/data`, ikon: "data" },
        { label: "Kontrak data", href: `${dasar}/kontrak`, ikon: "kontrak" },
      ],
    },
    {
      judul: "Olah",
      item: [
        { label: "Bersihkan", href: `${dasar}/bersihkan`, ikon: "bersihkan" },
        { label: "Jelajahi", href: `${dasar}/jelajahi`, ikon: "jelajahi" },
        { label: "Tanya data", href: `${dasar}/tanya`, ikon: "tanya" },
      ],
    },
    {
      judul: "Model",
      item: [
        { label: "Latih model", href: `${dasar}/model`, ikon: "model" },
        { label: "Periksa label", href: `${dasar}/label`, ikon: "label" },
        { label: "Klaster", href: `${dasar}/klaster`, ikon: "klaster" },
        { label: "Prediksi", href: `${dasar}/prediksi`, ikon: "prediksi" },
      ],
    },
    {
      judul: "Keluar",
      item: [
        { label: "Unduh", href: `${dasar}/unduh`, ikon: "unduh" },
        { label: "Kunci API", href: "/kunci-api", ikon: "api" },
        { label: "Pengaturan", href: "/pengaturan", ikon: "pengaturan" },
      ],
    },
  ];
}
