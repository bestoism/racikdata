"use client";

import { useState } from "react";
import {
  bandingkanDuaEksperimen,
  formatSkor,
  formatUkuranByte,
  labelAlgoritma,
  labelStatusKontrakEksperimen,
  nilaiMaePositif,
} from "@/lib/model/penjelasan";
import type { EksperimenRekaman } from "@/lib/penyimpanan/indexeddb";

interface PropsRiwayatEksperimenPanel {
  riwayat: EksperimenRekaman[];
  eksperimenAktifId: string | null;
  adalahProyekCloud: boolean;
  sedangProses: boolean;
  onPilihEksperimen: (eks: EksperimenRekaman) => void;
  onUlangiKirimCloud: (eks: EksperimenRekaman) => void;
}

function formatWaktu(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) {
    return iso;
  }
  return t.toLocaleString("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function skorUtamaTeks(eks: EksperimenRekaman): string {
  if (eks.tugas === "regresi") {
    return `MAE ${formatSkor(nilaiMaePositif(eks.hasil.uji.mae ?? 0))}`;
  }
  return `F1 ${formatSkor(eks.hasil.uji.f1_makro ?? 0)}`;
}

export function RiwayatEksperimenPanel({
  riwayat,
  eksperimenAktifId,
  adalahProyekCloud,
  sedangProses,
  onPilihEksperimen,
  onUlangiKirimCloud,
}: PropsRiwayatEksperimenPanel) {
  const [bandingAId, setBandingAId] = useState<string>("");
  const [bandingBId, setBandingBId] = useState<string>("");

  const eksA =
    riwayat.find((e) => e.id === bandingAId) ?? riwayat[0] ?? null;
  const eksB =
    riwayat.find((e) => e.id === bandingBId) ?? riwayat[1] ?? null;

  const hasilBanding =
    eksA && eksB && eksA.id !== eksB.id
      ? bandingkanDuaEksperimen(eksA, eksB)
      : null;

  return (
    <div
      data-testid="panel-riwayat-eksperimen"
      className="grid min-w-0 gap-3 rounded-panel bg-panel p-[18px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-semibold text-teks">
          Riwayat eksperimen ({riwayat.length})
        </h2>
        <span className="text-[12px] text-redup">
          Klik eksperimen untuk melihat rincian hasil atau bandingkan dua
          eksperimen.
        </span>
      </div>

      {riwayat.length === 0 ? (
        <p className="m-0 text-[13px] text-redup">
          Belum ada eksperimen tersimpan di proyek ini.
        </p>
      ) : (
        <div className="grid gap-2">
          {riwayat.map((eks, idx) => {
            const aktif = eks.id === eksperimenAktifId;
            return (
              <div
                key={eks.id}
                data-testid={`eksperimen-item-${idx}`}
                className={`rounded-isi border p-3 text-[13px] ${
                  aktif
                    ? "border-lime bg-naik text-teks"
                    : "border-garis bg-bidang text-redup"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onPilihEksperimen(eks)}
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-left text-inherit"
                  >
                    <div className="font-medium text-teks">
                      {eks.nama}{" "}
                      <span className="font-normal text-redup">
                        | Pemenang: {labelAlgoritma(eks.hasil.pemenang)} (
                        {skorUtamaTeks(eks)})
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] text-redup">
                      Data: Versi {eks.datasetVersi} (SHA-256{" "}
                      {eks.datasetSha256.slice(0, 10)}) | Kontrak:{" "}
                      {eks.kontrakNama
                        ? `${eks.kontrakNama} v${eks.kontrakVersi}`
                        : "tidak ada"}{" "}
                      ({labelStatusKontrakEksperimen(eks.kontrakStatus)}) |
                      Mesin: v{eks.versiMesin} | Split:{" "}
                      {eks.konfigurasi.split ?? "acak"} (uji{" "}
                      {Math.round((eks.konfigurasi.porsi_uji ?? 0.2) * 100)}%,{" "}
                      {eks.konfigurasi.lipatan ?? 5} lipatan) |{" "}
                      {formatWaktu(eks.dibuat)}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-2 text-[11px]">
                      <span>
                        Model:{" "}
                        {eks.modelTersimpan
                          ? `di browser (${eks.modelUkuranByte !== null ? formatUkuranByte(eks.modelUkuranByte) : "-"})`
                          : "tidak tersimpan"}
                      </span>
                      {eks.kolomBocorDipakai.length > 0 && (
                        <span className="text-buruk">
                          Kolom bocor ikut dipakai:{" "}
                          {eks.kolomBocorDipakai.join(", ")}
                        </span>
                      )}
                    </div>
                  </button>

                  {adalahProyekCloud && !eks.tersinkronCloud && (
                    <button
                      type="button"
                      disabled={sedangProses}
                      data-testid={`tombol-ulangi-eksperimen-cloud-${idx}`}
                      onClick={() => onUlangiKirimCloud(eks)}
                      className="rounded-tombol border border-awas bg-naik px-2.5 py-1 text-[11px] font-medium text-awas"
                    >
                      Kirim metadata ke server
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bandingkan dua eksperimen */}
      {riwayat.length >= 2 && (
        <div
          data-testid="panel-bandingkan-eksperimen"
          className="mt-2 border-t border-garis pt-4"
        >
          <h3 className="m-0 mb-2 text-[14px] font-semibold text-teks">
            Bandingkan dua eksperimen
          </h3>

          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-[12px] text-redup">
              <span>Eksperimen A</span>
              <select
                value={eksA?.id ?? ""}
                data-testid="banding-eksperimen-a"
                onChange={(e) => setBandingAId(e.target.value)}
                className="rounded-tombol border border-garis bg-naik px-2.5 py-1.5 text-[13px] text-teks"
              >
                {riwayat.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nama} ({skorUtamaTeks(e)})
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-[12px] text-redup">
              <span>Eksperimen B</span>
              <select
                value={eksB?.id ?? ""}
                data-testid="banding-eksperimen-b"
                onChange={(e) => setBandingBId(e.target.value)}
                className="rounded-tombol border border-garis bg-naik px-2.5 py-1.5 text-[13px] text-teks"
              >
                {riwayat.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nama} ({skorUtamaTeks(e)})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {hasilBanding && eksA && eksB && (
            <div className="grid gap-2.5">
              {(!hasilBanding.sebandingUji || !hasilBanding.sebandingCv) && (
                <div
                  role="alert"
                  data-testid="peringatan-tidak-sebanding"
                  className="rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
                >
                  <strong>Skor tidak bisa dibandingkan langsung:</strong>{" "}
                  {hasilBanding.alasanTidakSebanding.join("; ")}.
                </div>
              )}

              {(hasilBanding.fiturHanyaDiA.length > 0 ||
                hasilBanding.fiturHanyaDiB.length > 0) && (
                <div
                  data-testid="info-beda-fitur"
                  className="rounded-isi border border-garis bg-naik px-3.5 py-2 text-[12px] text-redup"
                >
                  Perbedaan fitur yang dipakai:{" "}
                  {hasilBanding.fiturHanyaDiA.length > 0 && (
                    <span>
                      hanya di A ({hasilBanding.fiturHanyaDiA.join(", ")})
                    </span>
                  )}
                  {hasilBanding.fiturHanyaDiA.length > 0 &&
                    hasilBanding.fiturHanyaDiB.length > 0 &&
                    " | "}
                  {hasilBanding.fiturHanyaDiB.length > 0 && (
                    <span>
                      hanya di B ({hasilBanding.fiturHanyaDiB.join(", ")})
                    </span>
                  )}
                  .
                </div>
              )}

              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel perbandingan dua eksperimen"
                className="max-w-full overflow-x-auto rounded-isi border border-garis bg-bidang"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-garis text-left text-redup">
                      <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                        Aspek
                      </th>
                      <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                        A: {eksA.nama}
                      </th>
                      <th className="px-2.5 py-2 font-medium whitespace-nowrap">
                        B: {eksB.nama}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-garis">
                      <td className="px-2.5 py-2 text-redup">Target & tugas</td>
                      <td className="px-2.5 py-2 text-teks">
                        {eksA.target} ({eksA.tugas})
                      </td>
                      <td className="px-2.5 py-2 text-teks">
                        {eksB.target} ({eksB.tugas})
                      </td>
                    </tr>
                    <tr className="border-b border-garis">
                      <td className="px-2.5 py-2 text-redup">Pemenang</td>
                      <td className="px-2.5 py-2 font-medium text-teks">
                        {labelAlgoritma(eksA.hasil.pemenang)}
                      </td>
                      <td className="px-2.5 py-2 font-medium text-teks">
                        {labelAlgoritma(eksB.hasil.pemenang)}
                      </td>
                    </tr>
                    <tr className="border-b border-garis">
                      <td className="px-2.5 py-2 text-redup">Skor uji</td>
                      <td className="px-2.5 py-2 text-teks">
                        {skorUtamaTeks(eksA)}
                      </td>
                      <td className="px-2.5 py-2 text-teks">
                        {skorUtamaTeks(eksB)}
                      </td>
                    </tr>
                    <tr className="border-b border-garis">
                      <td className="px-2.5 py-2 text-redup">
                        Versi data & split
                      </td>
                      <td className="px-2.5 py-2 text-teks">
                        v{eksA.datasetVersi} ({eksA.konfigurasi.split ?? "acak"},
                        uji{" "}
                        {Math.round((eksA.konfigurasi.porsi_uji ?? 0.2) * 100)}%,{" "}
                        {eksA.konfigurasi.lipatan ?? 5} lipatan)
                      </td>
                      <td className="px-2.5 py-2 text-teks">
                        v{eksB.datasetVersi} ({eksB.konfigurasi.split ?? "acak"},
                        uji{" "}
                        {Math.round((eksB.konfigurasi.porsi_uji ?? 0.2) * 100)}%,{" "}
                        {eksB.konfigurasi.lipatan ?? 5} lipatan)
                      </td>
                    </tr>
                    <tr>
                      <td className="px-2.5 py-2 text-redup">Versi mesin</td>
                      <td className="px-2.5 py-2 text-teks">
                        v{eksA.versiMesin}
                      </td>
                      <td className="px-2.5 py-2 text-teks">
                        v{eksB.versiMesin}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
