"use client";

import Link from "next/link";
import {
  ALGORITMA_KLASIFIKASI,
  ALGORITMA_REGRESI,
} from "@/lib/mesin/konstanta";
import type { SaranLatihan, TugasModel } from "@/lib/mesin/tipe";
import {
  ALGORITMA_LAMBAT_BESAR,
  BATAS_BARIS_ALGORITMA_LAMBAT,
  labelAlgoritma,
  labelStatusKontrakEksperimen,
} from "@/lib/model/penjelasan";
import type {
  StatusKontrakEksperimen,
  VersiDataset,
} from "@/lib/penyimpanan/indexeddb";

interface PropsPengaturanLatih {
  proyekId: string;
  daftarVersi: VersiDataset[];
  versiDipilih: VersiDataset;
  statusKontrak: StatusKontrakEksperimen;
  kontrakLabel: string | null;
  alasanKontrakUsang?: string;
  target: string;
  tugas: TugasModel;
  namaEksperimen: string;
  saran: SaranLatihan | null;
  kolomDibuang: Set<string>;
  split: "acak" | "grup" | "waktu";
  porsiUjiPersen: number;
  lipatan: number;
  kolomGrup: string;
  kolomWaktu: string;
  algoritmaDipilih: string[];
  ujiTidakNetral: boolean;
  sedangProses: boolean;
  onUbahVersi: (id: string) => void;
  onUbahTarget: (target: string) => void;
  onUbahTugas: (tugas: TugasModel) => void;
  onUbahNamaEksperimen: (nama: string) => void;
  onToggleBuangKolom: (kolom: string) => void;
  onUbahSplit: (split: "acak" | "grup" | "waktu") => void;
  onUbahPorsiUji: (persen: number) => void;
  onUbahLipatan: (lipatan: number) => void;
  onUbahKolomGrup: (kolom: string) => void;
  onUbahKolomWaktu: (kolom: string) => void;
  onToggleAlgoritma: (alg: string) => void;
  onMuatUlangSaran: () => void;
}

export function PengaturanLatih({
  proyekId,
  daftarVersi,
  versiDipilih,
  statusKontrak,
  kontrakLabel,
  alasanKontrakUsang,
  target,
  tugas,
  namaEksperimen,
  saran,
  kolomDibuang,
  split,
  porsiUjiPersen,
  lipatan,
  kolomGrup,
  kolomWaktu,
  algoritmaDipilih,
  ujiTidakNetral,
  sedangProses,
  onUbahVersi,
  onUbahTarget,
  onUbahTugas,
  onUbahNamaEksperimen,
  onToggleBuangKolom,
  onUbahSplit,
  onUbahPorsiUji,
  onUbahLipatan,
  onUbahKolomGrup,
  onUbahKolomWaktu,
  onToggleAlgoritma,
  onMuatUlangSaran,
}: PropsPengaturanLatih) {
  const semuaKolom = versiDipilih.profil.kolom.map((k) => k.nama);
  const kandidatFitur = semuaKolom.filter((c) => c !== target);
  const daftarAlgoritma =
    tugas === "klasifikasi" ? ALGORITMA_KLASIFIKASI : ALGORITMA_REGRESI;

  const petaSaranBuang = new Map(
    (saran?.buang ?? []).map((b) => [b.kolom, b.alasan]),
  );

  const kolomBocorDipakai = (saran?.temuan ?? [])
    .filter(
      (t) =>
        t.jenis === "terlalu_sempurna" &&
        t.kolom !== null &&
        t.kolom !== target &&
        !kolomDibuang.has(t.kolom),
    )
    .map((t) => t.kolom!);

  const kolomMiripIdDipakai = (saran?.temuan ?? [])
    .filter(
      (t) =>
        t.jenis === "mirip_id" &&
        t.kolom !== null &&
        t.kolom !== target &&
        !kolomDibuang.has(t.kolom),
    )
    .map((t) => t.kolom!);

  const temuanDuplikat = (saran?.temuan ?? []).find(
    (t) => t.jenis === "duplikat",
  );

  const adaAlgoritmaLambat =
    versiDipilih.profil.baris > BATAS_BARIS_ALGORITMA_LAMBAT &&
    algoritmaDipilih.some((a) => ALGORITMA_LAMBAT_BESAR.has(a));

  const ditolakKontrak = statusKontrak === "ditolak";

  return (
    <div className="grid min-w-0 gap-3">
      {/* Gerbang kontrak versi data yang dipilih */}
      <div
        data-testid="gerbang-kontrak-model"
        data-status-kontrak={statusKontrak}
        className={`rounded-panel border bg-panel px-[18px] py-3.5 text-[13px] ${
          ditolakKontrak
            ? "border-buruk text-buruk"
            : statusKontrak === "lolos"
              ? "border-garis text-teks"
              : "border-awas text-awas"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-medium">
              Status kontrak Versi {versiDipilih.nomor}:{" "}
              {labelStatusKontrakEksperimen(statusKontrak)}
              {kontrakLabel ? ` (${kontrakLabel})` : ""}
            </span>
            {ditolakKontrak ? (
              <p className="mt-1 mb-0 text-[12px] text-buruk">
                Data yang berstatus ditolak tidak boleh dilatih. Perbaiki data
                di halaman Bersihkan atau periksa ulang di halaman Kontrak data.
              </p>
            ) : statusKontrak === "usang" ? (
              <p className="mt-1 mb-0 text-[12px] text-awas">
                {alasanKontrakUsang ??
                  "Hasil pemeriksaan kontrak lama sudah usang. Kamu tetap bisa melanjutkan, tetapi sebaiknya periksa ulang dulu."}
              </p>
            ) : statusKontrak === "belum_diperiksa" ||
              statusKontrak === "tidak_ada" ? (
              <p className="mt-1 mb-0 text-[12px] text-awas">
                Versi data ini belum diperiksa dengan kontrak aktif. Kamu tetap
                bisa melatih, tetapi disarankan memeriksa kontrak terlebih
                dahulu.
              </p>
            ) : statusKontrak === "peringatan" ? (
              <p className="mt-1 mb-0 text-[12px] text-awas">
                Pemeriksaan kontrak mencatat peringatan. Kamu tetap bisa
                melanjutkan pelatihan.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/proyek/${proyekId}/kontrak`}
              className="rounded-tombol border border-garis bg-naik px-3 py-1 text-[12px] font-medium text-teks no-underline hover:border-[#4a5047]"
            >
              Kontrak data
            </Link>
            {ditolakKontrak && (
              <Link
                href={`/proyek/${proyekId}/bersihkan`}
                className="rounded-tombol border border-lime bg-lime px-3 py-1 text-[12px] font-medium text-tinta no-underline"
              >
                Bersihkan data
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Peringatan jika data atau turunannya sudah pernah dinilai pada target yang sama */}
      {ujiTidakNetral && (
        <div
          role="status"
          data-testid="peringatan-uji-tidak-netral"
          className="rounded-panel border border-awas bg-panel px-[18px] py-3 text-[13px] text-awas"
        >
          Data ini (atau versi turunannya) sudah pernah dinilai pada data uji
          untuk target <strong>{target}</strong>. Jika pengaturan diubah
          berulang kali setelah melihat skor uji, skor uji tidak lagi sepenuhnya
          netral.
        </div>
      )}

      {/* Langkah 1 & 2: Pilih versi data, target, tugas, nama eksperimen */}
      <div className="min-w-0 rounded-panel bg-panel p-[18px]">
        <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
          1. Pilih data dan target
        </h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-[12px] text-redup">
            <span>Versi data</span>
            <select
              value={versiDipilih.id}
              disabled={sedangProses}
              data-testid="pilih-versi-model"
              onChange={(e) => onUbahVersi(e.target.value)}
              className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
            >
              {daftarVersi.map((v) => (
                <option key={v.id} value={v.id}>
                  Versi {v.nomor}: {v.namaFile} ({v.profil.baris} baris)
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-[12px] text-redup">
            <span>Kolom target (yang ditebak)</span>
            <select
              value={target}
              disabled={sedangProses}
              data-testid="pilih-target-model"
              onChange={(e) => onUbahTarget(e.target.value)}
              className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
            >
              <option value="">Pilih target...</option>
              {semuaKolom.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-[12px] text-redup">
            <span>Jenis tugas</span>
            <select
              value={tugas}
              disabled={sedangProses}
              data-testid="pilih-tugas-model"
              onChange={(e) => onUbahTugas(e.target.value as TugasModel)}
              className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
            >
              <option value="klasifikasi">Klasifikasi (tebak kategori)</option>
              <option value="regresi">Regresi (tebak angka)</option>
            </select>
          </label>

          <label className="grid gap-1 text-[12px] text-redup">
            <span>Nama eksperimen</span>
            <input
              type="text"
              maxLength={120}
              value={namaEksperimen}
              disabled={sedangProses}
              data-testid="input-nama-eksperimen"
              onChange={(e) => onUbahNamaEksperimen(e.target.value)}
              className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
            />
          </label>
        </div>
      </div>

      {/* Langkah 3: Saran pelatihan & pilihan fitur */}
      {target && (
        <div
          data-testid="panel-saran-latihan"
          className="min-w-0 rounded-panel bg-panel p-[18px]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-[15px] font-semibold text-teks">
                2. Tinjau saran dan pilih fitur
              </h2>
              {saran && (
                <p
                  data-testid="ringkasan-saran-tugas"
                  className="mt-1 mb-0 text-[13px] text-redup"
                >
                  Saran tugas:{" "}
                  <strong className="text-lime">{saran.tugas}</strong> (
                  {saran.alasan})
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={sedangProses}
              data-testid="tombol-muat-saran-latihan"
              onClick={onMuatUlangSaran}
              className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[12px] font-medium text-teks hover:border-[#4a5047]"
            >
              Muat ulang saran
            </button>
          </div>

          {temuanDuplikat && (
            <div
              role="status"
              data-testid="peringatan-duplikat-fitur"
              className="mb-3 rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              {temuanDuplikat.pesan}
            </div>
          )}

          {kolomBocorDipakai.length > 0 && (
            <div
              role="alert"
              data-testid="peringatan-kolom-bocor"
              className="mb-3 rounded-isi border border-buruk bg-naik px-3.5 py-2.5 text-[13px] text-buruk"
            >
              <strong>Peringatan kebocoran target:</strong> kolom{" "}
              <strong>{kolomBocorDipakai.join(", ")}</strong> terdeteksi terlalu
              sempurna menebak target. Jika tetap dipakai, skor bisa tampak
              sangat tinggi tetapi gagal pada data baru. Konfirmasi akan diminta
              sebelum mulai melatih.
            </div>
          )}

          {kolomMiripIdDipakai.length > 0 && (
            <div
              role="status"
              data-testid="peringatan-mirip-id"
              className="mb-3 rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
            >
              <strong>Peringatan kolom mirip ID:</strong>{" "}
              {kolomMiripIdDipakai.join(", ")} hampir unik di setiap baris dan
              biasanya tidak membantu tebakan pada data baru.
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {kandidatFitur.map((kolom) => {
              const dibuang = kolomDibuang.has(kolom);
              const alasanBuang = petaSaranBuang.get(kolom);
              return (
                <label
                  key={kolom}
                  data-testid={`fitur-kartu-${kolom}`}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-isi border p-3 text-[13px] ${
                    dibuang
                      ? "border-garis bg-bidang text-redup"
                      : "border-garis bg-naik text-teks"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={!dibuang}
                    disabled={sedangProses}
                    data-testid={`fitur-cek-${kolom}`}
                    onChange={() => onToggleBuangKolom(kolom)}
                    className="mt-0.5 h-4 w-4 accent-lime"
                  />
                  <div className="min-w-0">
                    <div className="font-medium break-words">
                      {kolom}{" "}
                      {alasanBuang && (
                        <span className="text-[11px] font-normal text-awas">
                          (disarankan keluar)
                        </span>
                      )}
                    </div>
                    {alasanBuang && (
                      <p className="mt-0.5 mb-0 text-[12px] text-redup">
                        {alasanBuang}
                      </p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Langkah 4 & 5: Pembagian data dan algoritma */}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <div className="min-w-0 rounded-panel bg-panel p-[18px]">
          <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
            3. Pengaturan pembagian data
          </h2>
          <div className="grid gap-3">
            <label className="grid gap-1 text-[12px] text-redup">
              <span>Cara membagi data latih dan uji</span>
              <select
                value={split}
                disabled={sedangProses}
                data-testid="pilih-split-model"
                onChange={(e) =>
                  onUbahSplit(e.target.value as "acak" | "grup" | "waktu")
                }
                className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
              >
                <option value="acak">
                  {tugas === "klasifikasi"
                    ? "Acak dengan proporsi kelas terjaga"
                    : "Acak"}
                </option>
                <option value="grup">Per grup (satu grup tidak terpecah)</option>
                <option value="waktu">Urut waktu (masa lalu ke masa depan)</option>
              </select>
            </label>

            {split === "grup" && (
              <label className="grid gap-1 text-[12px] text-redup">
                <span>Kolom grup (wajib)</span>
                <select
                  value={kolomGrup}
                  disabled={sedangProses}
                  data-testid="pilih-kolom-grup"
                  onChange={(e) => onUbahKolomGrup(e.target.value)}
                  className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                >
                  <option value="">Pilih kolom grup...</option>
                  {kandidatFitur.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {split === "waktu" && (
              <label className="grid gap-1 text-[12px] text-redup">
                <span>Kolom tanggal/waktu (wajib)</span>
                <select
                  value={kolomWaktu}
                  disabled={sedangProses}
                  data-testid="pilih-kolom-waktu"
                  onChange={(e) => onUbahKolomWaktu(e.target.value)}
                  className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                >
                  <option value="">Pilih kolom tanggal...</option>
                  {kandidatFitur.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-[12px] text-redup">
                <span>Porsi data uji (10 sampai 50%)</span>
                <input
                  type="number"
                  min={10}
                  max={50}
                  step={1}
                  value={porsiUjiPersen}
                  disabled={sedangProses}
                  data-testid="input-porsi-uji"
                  onChange={(e) => onUbahPorsiUji(Number(e.target.value))}
                  className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                />
              </label>
              <label className="grid gap-1 text-[12px] text-redup">
                <span>Lipatan validasi silang (2 sampai 10)</span>
                <input
                  type="number"
                  min={2}
                  max={10}
                  step={1}
                  value={lipatan}
                  disabled={sedangProses}
                  data-testid="input-lipatan"
                  onChange={(e) => onUbahLipatan(Number(e.target.value))}
                  className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[13px] text-teks"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-panel bg-panel p-[18px]">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="m-0 text-[15px] font-semibold text-teks">
              4. Pilih algoritma ({daftarAlgoritma.length})
            </h2>
            <span className="text-[12px] text-redup">
              Tebakan dasar selalu ikut otomatis.
            </span>
          </div>

          {adaAlgoritmaLambat && (
            <div
              role="status"
              data-testid="peringatan-algoritma-lambat"
              className="mb-3 rounded-isi border border-awas bg-naik px-3 py-2 text-[12px] text-awas"
            >
              Data memiliki lebih dari 10.000 baris. KNN, SVM, SVR, dan Naive
              Bayes dapat berjalan lebih lambat di browser.
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {daftarAlgoritma.map((alg) => (
              <label
                key={alg}
                className="flex cursor-pointer items-center gap-2.5 rounded-isi border border-garis bg-naik px-3 py-2 text-[13px] text-teks"
              >
                <input
                  type="checkbox"
                  checked={algoritmaDipilih.includes(alg)}
                  disabled={sedangProses}
                  data-testid={`algoritma-cek-${alg}`}
                  onChange={() => onToggleAlgoritma(alg)}
                  className="h-4 w-4 accent-lime"
                />
                <span>{labelAlgoritma(alg)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
