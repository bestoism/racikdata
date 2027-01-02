"use client";

import {
  BATAS_KELAS_MATRIKS,
  formatSkor,
  formatUkuranByte,
  labelAlgoritma,
  labelStatusKontrakEksperimen,
  nilaiMaePositif,
  susunPenjelasanAturan,
} from "@/lib/model/penjelasan";
import type { EksperimenRekaman } from "@/lib/penyimpanan/indexeddb";

interface PropsHasilLatihPanel {
  eksperimen: EksperimenRekaman;
  targetPribadi: boolean;
}

export function HasilLatihPanel({
  eksperimen,
  targetPribadi,
}: PropsHasilLatihPanel) {
  const { hasil } = eksperimen;
  const penjelasan = susunPenjelasanAturan(hasil, {
    kolomBocorDipakai: eksperimen.kolomBocorDipakai,
  });

  const adalahRegresi = hasil.tugas === "regresi";
  const skorUjiUtama = adalahRegresi
    ? nilaiMaePositif(hasil.uji.mae ?? 0)
    : (hasil.uji.f1_makro ?? 0);
  const skorUjiDasar = adalahRegresi
    ? nilaiMaePositif(hasil.uji_dasar.mae ?? 0)
    : (hasil.uji_dasar.f1_makro ?? 0);

  const maksPenting = Math.max(
    0.0001,
    ...hasil.penting.map((p) => Math.abs(p.nilai)),
  );
  const maksCv = Math.max(
    0.0001,
    ...hasil.papan.map((p) =>
      adalahRegresi ? nilaiMaePositif(p.rata_rata) : Math.max(0, p.rata_rata),
    ),
  );

  const jumlahKelas = hasil.kelas?.length ?? 0;

  return (
    <div data-testid="panel-hasil-latih" className="grid min-w-0 gap-3">
      {/* Peringatan khusus jika pemenang adalah tebakan dasar */}
      {penjelasan.pemenangDasar && (
        <div
          role="alert"
          data-testid="pemenang-dasar-peringatan"
          className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
        >
          <strong>Belum ada model yang berguna.</strong> Pemenang validasi
          silang hanyalah Tebakan dasar, jadi model ini belum layak dipakai
          untuk memprediksi data baru.
        </div>
      )}

      {/* Peringatan jika model joblib gagal disimpan ke IndexedDB karena kuota */}
      {!eksperimen.modelTersimpan && eksperimen.modelGalat && (
        <div
          role="alert"
          data-testid="peringatan-model-tidak-tersimpan"
          className="rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px] text-awas"
        >
          <strong>Model tidak tersimpan di browser:</strong>{" "}
          {eksperimen.modelGalat} Hasil dan riwayat eksperimen tetap tersimpan.
          {eksperimen.modelUkuranByte !== null &&
            ` Perkiraan ukuran model: ${formatUkuranByte(eksperimen.modelUkuranByte)}.`}
        </div>
      )}

      {/* Ringkasan skor uji pemenang (hanya pemenang + tebakan dasar) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[12px] text-redup">Pemenang validasi silang</div>
          <div
            data-testid="hasil-pemenang-model"
            className={`mt-1 text-[20px] font-semibold ${
              penjelasan.pemenangDasar ? "text-buruk" : "text-lime"
            }`}
          >
            {labelAlgoritma(hasil.pemenang)}
          </div>
          <div className="mt-1 text-[12px] text-redup">
            Target: <strong className="text-teks">{hasil.target}</strong> (
            {hasil.tugas})
          </div>
        </div>

        <div className="rounded-panel bg-panel p-[18px]">
          <div className="text-[12px] text-redup">
            {adalahRegresi
              ? "MAE di data uji (pemenang)"
              : "F1 makro di data uji (pemenang)"}
          </div>
          <div
            data-testid="skor-uji-utama"
            className="mt-1 text-[26px] leading-[1.2] font-semibold tracking-[-0.03em] text-teks"
          >
            {formatSkor(skorUjiUtama)}
          </div>
          <div
            data-testid="skor-uji-dasar"
            className="mt-1 text-[12px] text-redup"
          >
            Tebakan dasar: {formatSkor(skorUjiDasar)} | Data uji:{" "}
            {hasil.baris.uji.toLocaleString("id-ID")} baris
          </div>
          {adalahRegresi && (
            <div
              data-testid="info-mae-regresi"
              className="mt-1 text-[12px] text-redup"
            >
              MAE memakai satuan {hasil.target} dan makin kecil makin baik. RMSE:{" "}
              {formatSkor(hasil.uji.rmse ?? 0)}, R2:{" "}
              {formatSkor(hasil.uji.r2 ?? 0)}.
            </div>
          )}
          {!adalahRegresi && (
            <div className="mt-1 text-[12px] text-redup">
              Akurasi seimbang: {formatSkor(hasil.uji.akurasi_seimbang ?? 0)},
              Akurasi: {formatSkor(hasil.uji.akurasi ?? 0)}.
            </div>
          )}
        </div>

        <div
          data-testid="info-model-lokal"
          className="rounded-panel bg-panel p-[18px] text-[12px] text-redup"
        >
          <div className="font-medium text-teks">Catatan eksperimen</div>
          <div className="mt-1">
            Versi data: Versi {eksperimen.datasetVersi} (SHA-256{" "}
            <code className="text-teks">
              {eksperimen.datasetSha256.slice(0, 12)}
            </code>
            )
          </div>
          <div>
            Kontrak: {eksperimen.kontrakNama ? `${eksperimen.kontrakNama} v${eksperimen.kontrakVersi}` : "Belum ada"} (
            {labelStatusKontrakEksperimen(eksperimen.kontrakStatus)})
          </div>
          <div>Mesin: v{eksperimen.versiMesin}</div>
          <div className="mt-1 text-teks">
            Model joblib:{" "}
            {eksperimen.modelTersimpan
              ? `Tersimpan di browser ini (${eksperimen.modelUkuranByte !== null ? formatUkuranByte(eksperimen.modelUkuranByte) : "-"})`
              : "Tidak tersimpan di browser"}
          </div>
          {targetPribadi && (
            <div className="mt-1 text-awas">
              Target termasuk data pribadi: nama kelas dan matriks tidak dikirim
              ke server.
            </div>
          )}
        </div>
      </div>

      {/* Penjelasan hasil berbasis aturan (I1, tanpa LLM) */}
      <div
        data-testid="panel-penjelasan-i1"
        className="min-w-0 rounded-panel bg-panel p-[18px] text-[13px]"
      >
        <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
          Ringkasan dan penjelasan hasil
        </h2>
        <p className="mt-0 mb-2 text-teks">{penjelasan.ringkasanUtama}</p>

        {penjelasan.peringatanMesin.length > 0 && (
          <div
            data-testid="daftar-peringatan-mesin"
            className="mb-2.5 rounded-isi border border-awas bg-naik px-3.5 py-2.5 text-[12px] text-awas"
          >
            <div className="font-medium">Peringatan dari mesin:</div>
            <ul className="mt-1 mb-0 list-disc pl-5">
              {penjelasan.peringatanMesin.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}

        {penjelasan.butir.length > 0 && (
          <ul className="mt-0 mb-2.5 list-disc space-y-1 pl-5 text-redup">
            {penjelasan.butir.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}

        <div className="text-[12px] text-redup">
          <strong>Batasan:</strong> {penjelasan.catatanBatasan.join(" ")}
        </div>
      </div>

      {/* Peringkat validasi silang */}
      <div
        data-testid="panel-peringkat-cv"
        className="min-w-0 rounded-panel bg-panel p-[18px]"
      >
        <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
          Peringkat validasi silang ({eksperimen.konfigurasi.lipatan ?? 5}{" "}
          lipatan,{" "}
          {adalahRegresi ? "MAE makin kecil makin baik" : "F1 makro"})
        </h2>
        <div
          tabIndex={0}
          role="region"
          aria-label="Tabel peringkat validasi silang"
          className="max-w-full overflow-x-auto"
        >
          <table
            data-testid="tabel-peringkat-cv"
            className="w-full border-collapse text-[13px]"
          >
            <thead>
              <tr className="border-b border-garis text-left text-redup">
                <th className="px-2 py-2 font-medium whitespace-nowrap">
                  Peringkat
                </th>
                <th className="px-2 py-2 font-medium whitespace-nowrap">
                  Algoritma
                </th>
                <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                  Rata-rata CV
                </th>
                <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                  Simpangan
                </th>
                <th className="px-2 py-2 font-medium whitespace-nowrap">
                  Perbandingan
                </th>
              </tr>
            </thead>
            <tbody>
              {hasil.papan.map((item, idx) => {
                const nilaiTampil = adalahRegresi
                  ? nilaiMaePositif(item.rata_rata)
                  : item.rata_rata;
                const lebar = Math.min(
                  100,
                  Math.max(2, (Math.abs(nilaiTampil) / maksCv) * 100),
                );
                const menang = idx === 0;
                return (
                  <tr
                    key={item.algoritma}
                    data-testid={`cv-baris-${item.algoritma}`}
                    className="border-b border-garis last:border-0"
                  >
                    <td className="px-2 py-2 whitespace-nowrap text-redup">
                      #{idx + 1}
                    </td>
                    <td className="px-2 py-2 font-medium whitespace-nowrap text-teks">
                      {labelAlgoritma(item.algoritma)}{" "}
                      {menang && (
                        <span
                          className={
                            penjelasan.pemenangDasar
                              ? "text-[11px] text-buruk"
                              : "text-[11px] text-lime"
                          }
                        >
                          (tertinggi)
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap text-teks">
                      {formatSkor(nilaiTampil)}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap text-redup">
                      ± {formatSkor(item.simpangan)}
                    </td>
                    <td className="min-w-[110px] px-2 py-2">
                      <div
                        aria-hidden="true"
                        className="h-2 w-full overflow-hidden rounded bg-[#2c302b]"
                      >
                        <div
                          className={`h-full rounded-r ${
                            menang && !penjelasan.pemenangDasar
                              ? "bg-lime"
                              : "bg-seri1"
                          }`}
                          style={{ width: `${lebar}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Matriks kebingungan (klasifikasi) dan pengaruh fitur */}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {!adalahRegresi && (
          <div
            data-testid="panel-matriks-kebingungan"
            className="min-w-0 rounded-panel bg-panel p-[18px]"
          >
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Benar dan salah tebak (data uji)
            </h2>
            {jumlahKelas > BATAS_KELAS_MATRIKS ? (
              <p
                data-testid="info-matriks-terlalu-besar"
                className="m-0 text-[13px] text-awas"
              >
                Jumlah kelas terlalu banyak ({jumlahKelas} kelas, batas{" "}
                {BATAS_KELAS_MATRIKS}), jadi matriks kebingungan penuh tidak
                ditampilkan dan tidak dikirim ke server.
              </p>
            ) : hasil.kelas && hasil.matriks ? (
              <div
                tabIndex={0}
                role="region"
                aria-label="Tabel matriks kebingungan"
                className="max-w-full overflow-x-auto"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-garis text-left text-redup">
                      <th className="px-2 py-2 font-medium whitespace-nowrap">
                        Kenyataan \ Tebakan
                      </th>
                      {hasil.kelas.map((k) => (
                        <th
                          key={k}
                          className="px-2 py-2 text-right font-medium whitespace-nowrap"
                        >
                          Tebak: {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {hasil.kelas.map((kBaris, rIdx) => (
                      <tr
                        key={kBaris}
                        className="border-b border-garis last:border-0"
                      >
                        <th
                          scope="row"
                          className="px-2 py-2 text-left font-medium whitespace-nowrap text-teks"
                        >
                          Asli: {kBaris}
                        </th>
                        {(hasil.matriks?.[rIdx] ?? []).map((nilai, cIdx) => (
                          <td
                            key={`${rIdx}-${cIdx}`}
                            className={`px-2 py-2 text-right whitespace-nowrap ${
                              rIdx === cIdx
                                ? "font-semibold text-teks"
                                : "text-redup"
                            }`}
                          >
                            {nilai.toLocaleString("id-ID")}
                            {rIdx === cIdx ? " (tepat)" : ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="m-0 text-[13px] text-redup">
                Matriks kebingungan tidak tersedia (misalnya disamarkan karena
                target merupakan data pribadi).
              </p>
            )}
          </div>
        )}

        <div
          data-testid="panel-pengaruh-fitur"
          className="min-w-0 rounded-panel bg-panel p-[18px]"
        >
          <h2 className="m-0 mb-1 text-[15px] font-semibold text-teks">
            Pengaruh fitur terhadap tebakan
          </h2>
          <p className="mt-0 mb-3 text-[12px] text-redup">
            Menunjukkan seberapa besar penurunan skor saat nilai fitur diacak di
            data uji. Pengaruh fitur bukan bukti sebab akibat.
          </p>
          <div
            tabIndex={0}
            role="region"
            aria-label="Tabel pengaruh fitur"
            className="max-w-full overflow-x-auto"
          >
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-garis text-left text-redup">
                  <th className="px-2 py-2 font-medium whitespace-nowrap">
                    Fitur
                  </th>
                  <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                    Pengaruh
                  </th>
                  <th className="px-2 py-2 font-medium whitespace-nowrap">
                    Skala relatif
                  </th>
                </tr>
              </thead>
              <tbody>
                {hasil.penting.map((f) => {
                  const lebar = Math.min(
                    100,
                    Math.max(2, (Math.abs(f.nilai) / maksPenting) * 100),
                  );
                  return (
                    <tr
                      key={f.fitur}
                      className="border-b border-garis last:border-0"
                    >
                      <td className="px-2 py-2 font-medium whitespace-nowrap text-teks">
                        {f.fitur}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap text-teks">
                        {formatSkor(f.nilai)}
                      </td>
                      <td className="min-w-[100px] px-2 py-2">
                        <div
                          aria-hidden="true"
                          className="h-2 w-full overflow-hidden rounded bg-[#2c302b]"
                        >
                          <div
                            className="h-full rounded-r bg-seri1"
                            style={{ width: `${lebar}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
