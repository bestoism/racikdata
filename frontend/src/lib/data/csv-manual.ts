function bungkusSelCsv(nilai: string): string {
  if (/[",;\t|\r\n]/.test(nilai)) {
    return `"${nilai.replaceAll('"', '""')}"`;
  }
  return nilai;
}

export function serialisasiCsv(kolom: string[], baris: string[][]): string {
  const judul = kolom.map((k) => bungkusSelCsv(k.trim())).join(",");
  const isiBaris = baris.map((row) =>
    kolom.map((_, idx) => bungkusSelCsv(row[idx] ?? "")).join(","),
  );
  return `${[judul, ...isiBaris].join("\n")}\n`;
}

export function pecahTempelExcel(teks: string): string[][] {
  const baris: string[][] = [];
  let barisSaatIni: string[] = [];
  let selSaatIni = "";
  let dalamKutip = false;

  for (let i = 0; i < teks.length; i += 1) {
    const ch = teks[i];
    if (dalamKutip) {
      if (ch === '"') {
        if (teks[i + 1] === '"') {
          selSaatIni += '"';
          i += 1;
        } else {
          dalamKutip = false;
        }
      } else {
        selSaatIni += ch;
      }
      continue;
    }

    if (ch === '"' && selSaatIni.length === 0) {
      dalamKutip = true;
    } else if (ch === "\t") {
      barisSaatIni.push(selSaatIni);
      selSaatIni = "";
    } else if (ch === "\r") {
      if (teks[i + 1] === "\n") {
        i += 1;
      }
      barisSaatIni.push(selSaatIni);
      baris.push(barisSaatIni);
      barisSaatIni = [];
      selSaatIni = "";
    } else if (ch === "\n") {
      barisSaatIni.push(selSaatIni);
      baris.push(barisSaatIni);
      barisSaatIni = [];
      selSaatIni = "";
    } else {
      selSaatIni += ch;
    }
  }

  if (selSaatIni.length > 0 || barisSaatIni.length > 0) {
    barisSaatIni.push(selSaatIni);
    baris.push(barisSaatIni);
  }

  return baris.filter((row) => row.some((sel) => sel.length > 0));
}
