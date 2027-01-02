import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const dirSkrip = path.dirname(fileURLToPath(import.meta.url));
const akarFrontend = path.resolve(dirSkrip, "..");
const sumberMesin = path.resolve(akarFrontend, "..", "mesin", "racik_mesin");
const sumberContohCsv = path.resolve(
  akarFrontend,
  "..",
  "contoh-data",
  "pelanggan.csv",
);
const sumberKonstanta = path.resolve(
  akarFrontend,
  "src",
  "lib",
  "mesin",
  "konstanta.ts",
);
const sumberWorker = path.resolve(
  akarFrontend,
  "src",
  "lib",
  "mesin",
  "worker.ts",
);

const tujuanBundel = path.resolve(akarFrontend, "public", "racik-mesin.json");
const tujuanWorker = path.resolve(akarFrontend, "public", "mesin-worker.mjs");
const tujuanContohCsv = path.resolve(
  akarFrontend,
  "public",
  "contoh-pelanggan.csv",
);
const tujuanManifest = path.resolve(
  akarFrontend,
  "public",
  "racik-mesin-manifest.json",
);

function hitungHashPendek(isi) {
  return crypto.createHash("sha256").update(isi).digest("hex").slice(0, 12);
}

function kumpulkanBerkasPython(dirSekarang, awalanRelatif, hasil) {
  const entri = fs
    .readdirSync(dirSekarang, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const item of entri) {
    if (item.name === "__pycache__" || item.name.endsWith(".pyc")) {
      continue;
    }
    const jalurLengkap = path.join(dirSekarang, item.name);
    const jalurRelatif = `${awalanRelatif}/${item.name}`;

    if (item.isDirectory()) {
      kumpulkanBerkasPython(jalurLengkap, jalurRelatif, hasil);
    } else if (item.isFile() && item.name.endsWith(".py")) {
      hasil[jalurRelatif] = fs.readFileSync(jalurLengkap, "utf8");
    }
  }
}

function transpileEsModule(sumberPath) {
  const kodeTs = fs.readFileSync(sumberPath, "utf8");
  const hasil = ts.transpileModule(kodeTs, {
    fileName: sumberPath,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: false,
      removeComments: false,
    },
  });

  const galat = (hasil.diagnostics ?? []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error,
  );
  if (galat.length > 0) {
    const pesan = galat
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))
      .join("\n");
    throw new Error(`Gagal transpile ${sumberPath}:\n${pesan}`);
  }

  return hasil.outputText;
}

function pastikanMandiri(kodeJs) {
  const polaStatisRelatif =
    /(?:^|\n)\s*import\s+(?:[\s\S]*?\s+from\s+)?["'](?:\.|@\/)[^"']*["']/m;
  const polaDinamisRelatif = /\bimport\s*\(\s*["'](?:\.|@\/)[^"']*["']\s*\)/m;
  const polaExport = /(?:^|\n)\s*export\s+/m;

  const cocokStatis = polaStatisRelatif.exec(kodeJs);
  if (cocokStatis) {
    throw new Error(
      `Worker statis tidak mandiri. Masih ditemukan import relatif atau alias @/: ${cocokStatis[0].trim()}`,
    );
  }

  const cocokDinamis = polaDinamisRelatif.exec(kodeJs);
  if (cocokDinamis) {
    throw new Error(
      `Worker statis tidak mandiri. Masih ditemukan dynamic import relatif atau alias @/: ${cocokDinamis[0].trim()}`,
    );
  }

  const cocokExport = polaExport.exec(kodeJs);
  if (cocokExport) {
    throw new Error(
      `Worker statis masih mengandung pernyataan export yang tidak diperlukan: ${cocokExport[0].trim()}`,
    );
  }
}

if (!fs.existsSync(sumberMesin)) {
  console.error(
    `Folder sumber mesin tidak ditemukan di: ${sumberMesin}. Pastikan folder mesin/racik_mesin tersedia.`,
  );
  process.exit(1);
}

for (const berkasWajib of [sumberKonstanta, sumberWorker, sumberContohCsv]) {
  if (!fs.existsSync(berkasWajib)) {
    console.error(`Berkas sumber tidak ditemukan: ${berkasWajib}`);
    process.exit(1);
  }
}

// 1. Kemas semua berkas Python racik_mesin ke public/racik-mesin.json
const berkasPython = {};
kumpulkanBerkasPython(sumberMesin, "racik_mesin", berkasPython);

const daftarJalur = Object.keys(berkasPython);
if (daftarJalur.length === 0) {
  console.error(`Tidak ada berkas Python di: ${sumberMesin}`);
  process.exit(1);
}

const initIsi = berkasPython["racik_mesin/__init__.py"] ?? "";
const cocokVersi = /__version__\s*=\s*["']([^"']+)["']/.exec(initIsi);
const versi = cocokVersi ? cocokVersi[1] : "0.0.0";

const isiBundelSementara = `${JSON.stringify({ versi, berkas: berkasPython }, null, 2)}\n`;
const hashMesin = hitungHashPendek(isiBundelSementara);
const isiBundelJson = `${JSON.stringify({ versi, hashMesin, berkas: berkasPython }, null, 2)}\n`;
const urlBundel = `/racik-mesin.json?v=${hashMesin}`;

// 2. Bangun public/mesin-worker.mjs mandiri dari konstanta.ts + worker.ts
const jsKonstanta = transpileEsModule(sumberKonstanta)
  .replace(/^export\s+/gm, "")
  .replace(
    /const\s+BUNDEL_MESIN_URL\s*=\s*["'][^"']+["'];/,
    `const BUNDEL_MESIN_URL = ${JSON.stringify(urlBundel)};`,
  );

const jsWorkerRaw = transpileEsModule(sumberWorker);
const jsWorkerTanpaImportKonstanta = jsWorkerRaw.replace(
  /^\s*import\s+\{[\s\S]*?\}\s+from\s+["']\.\/konstanta["'];?\s*\r?\n?/gm,
  "",
);

const isiWorkerMandiri = [
  "// Dibuat otomatis oleh scripts/kemas-mesin.mjs dari src/lib/mesin/konstanta.ts dan worker.ts.",
  "// Jangan edit manual dan jangan commit berkas ini.",
  jsKonstanta.trim(),
  "",
  jsWorkerTanpaImportKonstanta.trim(),
  "",
].join("\n");

pastikanMandiri(isiWorkerMandiri);

const hashWorker = hitungHashPendek(isiWorkerMandiri);
const urlWorker = `/mesin-worker.mjs?v=${hashWorker}`;

// 3. Salin contoh-data/pelanggan.csv tanpa duplikasi manual
const isiContohBytes = fs.readFileSync(sumberContohCsv);
const hashContoh = hitungHashPendek(isiContohBytes);
const urlContohCsv = `/contoh-pelanggan.csv?v=${hashContoh}`;

// 4. Tulis hasil kemasan dan manifest hash
fs.mkdirSync(path.dirname(tujuanBundel), { recursive: true });
fs.writeFileSync(tujuanBundel, isiBundelJson, "utf8");
fs.writeFileSync(tujuanWorker, isiWorkerMandiri, "utf8");
fs.copyFileSync(sumberContohCsv, tujuanContohCsv);
fs.writeFileSync(
  tujuanManifest,
  `${JSON.stringify(
    {
      versiMesin: versi,
      hashMesin,
      hashWorker,
      hashContoh,
      urlBundel,
      urlWorker,
      urlContohCsv,
    },
    null,
    2,
  )}\n`,
  "utf8",
);

console.log(
  `Berhasil mengemas ${daftarJalur.length} berkas racik_mesin (v${versi}, hash ${hashMesin}), mesin-worker.mjs (hash ${hashWorker}), dan contoh-pelanggan.csv (hash ${hashContoh}).`,
);
