"use client";

import { useState, type ClipboardEvent } from "react";
import { pecahTempelExcel, serialisasiCsv } from "@/lib/data/csv-manual";

interface PropsEditorTabelManual {
  sedangProses: boolean;
  onPratinjau: (namaFile: string, csvTeks: string) => void;
  onTutup: () => void;
}

export function EditorTabelManual({
  sedangProses,
  onPratinjau,
  onTutup,
}: PropsEditorTabelManual) {
  const [namaTabel, setNamaTabel] = useState("input_manual.csv");
  const [kolom, setKolom] = useState<string[]>(["kolom_1", "kolom_2"]);
  const [baris, setBaris] = useState<string[][]>([
    ["", ""],
    ["", ""],
  ]);
  const [galat, setGalat] = useState("");

  function ubahNamaKolom(indeks: number, nilai: string): void {
    setKolom((prev) => prev.map((k, i) => (i === indeks ? nilai : k)));
  }

  function tambahKolom(): void {
    setKolom((prev) => [...prev, `kolom_${prev.length + 1}`]);
    setBaris((prev) => prev.map((r) => [...r, ""]));
  }

  function hapusKolom(indeks: number): void {
    if (kolom.length <= 1) {
      return;
    }
    setKolom((prev) => prev.filter((_, i) => i !== indeks));
    setBaris((prev) => prev.map((r) => r.filter((_, i) => i !== indeks)));
  }

  function ubahSel(indeksBaris: number, indeksKolom: number, nilai: string): void {
    setBaris((prev) =>
      prev.map((row, r) =>
        r === indeksBaris
          ? row.map((sel, c) => (c === indeksKolom ? nilai : sel))
          : row,
      ),
    );
  }

  function tambahBaris(): void {
    setBaris((prev) => [...prev, kolom.map(() => "")]);
  }

  function hapusBaris(indeks: number): void {
    if (baris.length <= 1) {
      return;
    }
    setBaris((prev) => prev.filter((_, i) => i !== indeks));
  }

  function tanganiTempel(
    event: ClipboardEvent<HTMLTextAreaElement>,
    mulaiBaris: number,
    mulaiKolom: number,
  ): void {
    const teks = event.clipboardData.getData("text/plain");
    if (!teks.includes("\t") && !teks.includes("\n")) {
      return;
    }

    const matriks = pecahTempelExcel(teks);
    if (matriks.length <= 1 && (matriks[0]?.length ?? 0) <= 1) {
      return;
    }

    event.preventDefault();
    const lebarBaru = Math.max(
      kolom.length,
      mulaiKolom + Math.max(...matriks.map((r) => r.length)),
    );
    const tinggiBaru = Math.max(baris.length, mulaiBaris + matriks.length);

    const kolomBaru = [...kolom];
    while (kolomBaru.length < lebarBaru) {
      kolomBaru.push(`kolom_${kolomBaru.length + 1}`);
    }

    const barisBaru = Array.from({ length: tinggiBaru }, (_, r) => {
      const asal = baris[r] ?? [];
      return Array.from({ length: lebarBaru }, (_, c) => asal[c] ?? "");
    });

    for (let r = 0; r < matriks.length; r += 1) {
      for (let c = 0; c < matriks[r].length; c += 1) {
        barisBaru[mulaiBaris + r][mulaiKolom + c] = matriks[r][c];
      }
    }

    setKolom(kolomBaru);
    setBaris(barisBaru);
  }

  function kirimPratinjau(): void {
    setGalat("");
    const judulBersih = kolom.map((k) => k.trim());
    if (judulBersih.some((k) => k.length === 0)) {
      setGalat("Semua nama kolom wajib diisi sebelum pratinjau.");
      return;
    }

    const barisTerisi = baris.filter((r) => r.some((s) => s.length > 0));
    if (barisTerisi.length === 0) {
      setGalat("Isi minimal satu baris data terlebih dahulu.");
      return;
    }

    const nama = namaTabel.trim() || "input_manual.csv";
    const namaCsv = nama.toLowerCase().endsWith(".csv") ? nama : `${nama}.csv`;
    const csvTeks = serialisasiCsv(judulBersih, barisTerisi);
    onPratinjau(namaCsv, csvTeks);
  }

  return (
    <div
      data-testid="panel-input-manual"
      className="rounded-panel border border-garis bg-panel p-[18px]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[15px] font-semibold text-teks">
            Input tabel manual
          </h2>
          <p className="mt-1 mb-0 text-[13px] text-redup">
            Ketik langsung atau tempel beberapa sel dari Excel. Data akan diubah
            menjadi CSV dan diperiksa dengan pembaca yang sama.
          </p>
        </div>

        <button
          type="button"
          onClick={onTutup}
          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
        >
          Tutup editor
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-[13px] text-redup">
          <span>Nama berkas</span>
          <input
            type="text"
            value={namaTabel}
            onChange={(e) => setNamaTabel(e.target.value)}
            data-testid="manual-nama-file"
            className="rounded-tombol border border-garis bg-naik px-2.5 py-1.5 text-[13px] text-teks"
          />
        </label>

        <button
          type="button"
          onClick={tambahKolom}
          data-testid="manual-tambah-kolom"
          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
        >
          Tambah kolom
        </button>

        <button
          type="button"
          onClick={tambahBaris}
          data-testid="manual-tambah-baris"
          className="rounded-tombol border border-garis bg-naik px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
        >
          Tambah baris
        </button>
      </div>

      <div
        tabIndex={0}
        aria-label="Tabel input manual"
        className="max-w-full overflow-x-auto rounded-isi border border-garis bg-bidang"
      >
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-garis">
              <th className="w-10 px-2 py-2 text-left text-redup">#</th>
              {kolom.map((nama, c) => (
                <th key={`kol-${c}`} className="min-w-[160px] px-2 py-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={nama}
                      aria-label={`Nama kolom ${c + 1}`}
                      data-testid={`manual-kolom-${c}`}
                      onChange={(e) => ubahNamaKolom(c, e.target.value)}
                      className="w-full rounded-tombol border border-garis bg-naik px-2 py-1 text-[13px] font-medium text-teks"
                    />
                    {kolom.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Hapus kolom ${c + 1}`}
                        onClick={() => hapusKolom(c)}
                        className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-redup hover:text-buruk"
                      >
                        x
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="w-16 px-2 py-2 text-left text-redup">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {baris.map((row, r) => (
              <tr
                key={`baris-${r}`}
                className="border-b border-garis last:border-0"
              >
                <td className="px-2 py-2 align-top text-redup">{r + 1}</td>
                {kolom.map((_, c) => (
                  <td key={`sel-${r}-${c}`} className="px-2 py-1.5 align-top">
                    <textarea
                      rows={1}
                      value={row[c] ?? ""}
                      aria-label={`Baris ${r + 1} kolom ${c + 1}`}
                      data-testid={`manual-sel-${r}-${c}`}
                      onChange={(e) => ubahSel(r, c, e.target.value)}
                      onPaste={(e) => tanganiTempel(e, r, c)}
                      className="min-h-[34px] w-full resize-y rounded-tombol border border-garis bg-naik px-2 py-1 text-[13px] text-teks"
                    />
                  </td>
                ))}
                <td className="px-2 py-1.5 align-top">
                  <button
                    type="button"
                    disabled={baris.length <= 1}
                    aria-label={`Hapus baris ${r + 1}`}
                    onClick={() => hapusBaris(r)}
                    className="rounded-tombol border border-garis bg-naik px-2 py-1 text-[12px] text-redup hover:text-buruk disabled:opacity-40"
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {galat && (
        <p role="alert" className="mt-3 mb-0 text-[13px] text-buruk">
          {galat}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={sedangProses}
          data-testid="manual-pratinjau"
          onClick={kirimPratinjau}
          className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Pratinjau tabel
        </button>
      </div>
    </div>
  );
}
