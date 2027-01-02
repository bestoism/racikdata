"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/KonteksAuth";
import {
  PEMILIK_COBA,
  daftarSemuaVersiPemilik,
  hapusSemuaVersiProyek,
  type VersiDataset,
} from "@/lib/penyimpanan/indexeddb";
import { ambilKlienSupabase } from "@/lib/supabase/klien";
import {
  ambilDaftarProyek,
  buatProyekCloud,
  hapusProyekCloudLaluLokal,
  pindahkanModeCobaKeAkun,
  ubahProyekCloud,
  type ProyekCloud,
} from "@/lib/supabase/proyek";

function kelompokkanProyekCoba(
  semua: VersiDataset[],
): Array<{ sumberProyekId: string; jumlahVersi: number; namaTerbaru: string }> {
  const peta = new Map<string, VersiDataset[]>();
  for (const item of semua) {
    const daftar = peta.get(item.proyekId) ?? [];
    daftar.push(item);
    peta.set(item.proyekId, daftar);
  }
  return Array.from(peta.entries()).map(([sumberProyekId, daftar]) => {
    const urut = [...daftar].sort((a, b) => a.nomor - b.nomor);
    return {
      sumberProyekId,
      jumlahVersi: urut.length,
      namaTerbaru: urut[urut.length - 1]?.namaFile ?? sumberProyekId,
    };
  });
}

export function DaftarProyekKlien() {
  const { pengguna, memuat: memuatAuth } = useAuth();

  const [daftarProyek, setDaftarProyek] = useState<ProyekCloud[]>([]);
  const [dataCoba, setDataCoba] = useState<
    Array<{ sumberProyekId: string; jumlahVersi: number; namaTerbaru: string }>
  >([]);
  const [memuatDaftar, setMemuatDaftar] = useState(false);

  const [namaBaru, setNamaBaru] = useState("");
  const [deskripsiBaru, setDeskripsiBaru] = useState("");
  const [sedangSimpan, setSedangSimpan] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [editNama, setEditNama] = useState("");
  const [editDeskripsi, setEditDeskripsi] = useState("");

  const [konfirmasiHapusId, setKonfirmasiHapusId] = useState<string | null>(
    null,
  );
  const [gagalHapusLokal, setGagalHapusLokal] = useState<{
    proyekId: string;
    pesan: string;
  } | null>(null);

  const [migrasiSumberId, setMigrasiSumberId] = useState<string | null>(null);
  const [migrasiNama, setMigrasiNama] = useState("Proyek dari mode coba");
  const [migrasiSetuju, setMigrasiSetuju] = useState(false);
  const [sedangMigrasi, setSedangMigrasi] = useState(false);

  const [galat, setGalat] = useState("");
  const [pesan, setPesan] = useState("");

  const muatSemua = useCallback(async () => {
    setGalat("");
    try {
      const versiCoba = await daftarSemuaVersiPemilik(PEMILIK_COBA);
      setDataCoba(kelompokkanProyekCoba(versiCoba));
    } catch {
      setDataCoba([]);
    }

    const klien = ambilKlienSupabase();
    if (!pengguna || !klien) {
      setDaftarProyek([]);
      return;
    }

    setMemuatDaftar(true);
    try {
      const daftar = await ambilDaftarProyek(klien);
      setDaftarProyek(daftar);
    } catch (err) {
      setGalat(
        err instanceof Error
          ? err.message
          : "Gagal mengambil daftar proyek dari server.",
      );
    } finally {
      setMemuatDaftar(false);
    }
  }, [pengguna]);

  useEffect(() => {
    if (memuatAuth) {
      return;
    }
    let aktif = true;
    Promise.resolve().then(async () => {
      if (aktif) {
        await muatSemua();
      }
    });
    return () => {
      aktif = false;
    };
  }, [memuatAuth, muatSemua]);

  async function tanganiBuatProyek(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const klien = ambilKlienSupabase();
    if (!klien || !pengguna) {
      return;
    }

    setGalat("");
    setPesan("");
    setSedangSimpan(true);
    try {
      const baru = await buatProyekCloud(klien, {
        nama: namaBaru,
        deskripsi: deskripsiBaru,
      });
      setDaftarProyek((prev) => [baru, ...prev]);
      setNamaBaru("");
      setDeskripsiBaru("");
      setPesan(`Proyek "${baru.nama}" berhasil dibuat.`);
    } catch (err) {
      setGalat(err instanceof Error ? err.message : "Gagal membuat proyek.");
    } finally {
      setSedangSimpan(false);
    }
  }

  async function tanganiSimpanUbah(proyekId: string): Promise<void> {
    const klien = ambilKlienSupabase();
    if (!klien || !pengguna) {
      return;
    }

    setGalat("");
    setPesan("");
    setSedangSimpan(true);
    try {
      const diubah = await ubahProyekCloud(klien, proyekId, {
        nama: editNama,
        deskripsi: editDeskripsi,
      });
      setDaftarProyek((prev) =>
        prev.map((p) => (p.id === proyekId ? diubah : p)),
      );
      setEditId(null);
      setPesan(`Nama proyek diperbarui menjadi "${diubah.nama}".`);
    } catch (err) {
      setGalat(err instanceof Error ? err.message : "Gagal mengubah proyek.");
    } finally {
      setSedangSimpan(false);
    }
  }

  async function tanganiHapusProyek(proyekId: string): Promise<void> {
    const klien = ambilKlienSupabase();
    if (!klien || !pengguna) {
      return;
    }

    setGalat("");
    setPesan("");
    setGagalHapusLokal(null);
    setSedangSimpan(true);
    try {
      const hasil = await hapusProyekCloudLaluLokal(
        klien,
        pengguna.id,
        proyekId,
      );
      setDaftarProyek((prev) => prev.filter((p) => p.id !== proyekId));
      setKonfirmasiHapusId(null);

      if (!hasil.lokalTerhapus) {
        setGagalHapusLokal({
          proyekId,
          pesan:
            hasil.galatLokal ??
            "Metadata proyek sudah dihapus di server, tetapi data lokal di browser gagal dihapus.",
        });
      } else {
        setPesan("Proyek dan data lokalnya berhasil dihapus.");
      }
    } catch (err) {
      setGalat(err instanceof Error ? err.message : "Gagal menghapus proyek.");
    } finally {
      setSedangSimpan(false);
    }
  }

  async function cobaLagiHapusLokal(): Promise<void> {
    if (!gagalHapusLokal || !pengguna) {
      return;
    }
    setGalat("");
    setPesan("");
    try {
      await hapusSemuaVersiProyek(pengguna.id, gagalHapusLokal.proyekId);
      setGagalHapusLokal(null);
      setPesan("Data lokal proyek berhasil dihapus dari browser ini.");
    } catch {
      setGalat("Masih gagal menghapus data lokal di browser ini.");
    }
  }

  async function jalankanMigrasi(sumberProyekId: string): Promise<void> {
    const klien = ambilKlienSupabase();
    if (!klien || !pengguna) {
      return;
    }
    if (!migrasiSetuju) {
      setGalat("Centang persetujuan terlebih dahulu sebelum memindahkan data.");
      return;
    }

    setGalat("");
    setPesan("");
    setSedangMigrasi(true);
    try {
      const hasil = await pindahkanModeCobaKeAkun(klien, pengguna.id, {
        sumberProyekId,
        namaProyek: migrasiNama,
      });
      setMigrasiSumberId(null);
      setMigrasiSetuju(false);
      setPesan(
        `Berhasil memindahkan ${hasil.jumlahDataset} versi data ke proyek "${hasil.proyek.nama}".`,
      );
      await muatSemua();
    } catch (err) {
      setGalat(
        err instanceof Error
          ? err.message
          : "Pemindahan gagal. Data mode coba di browser ini tetap utuh.",
      );
    } finally {
      setSedangMigrasi(false);
    }
  }

  return (
    <section aria-labelledby="judul-daftar-proyek">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="judul-daftar-proyek"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            Daftar proyek
          </h1>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            Kumpulkan data, kontrak, dan percobaan model untuk setiap pekerjaan
            di satu tempat.
          </p>
        </div>

        {!pengguna && !memuatAuth && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/masuk?tujuan=/proyek"
              className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
            >
              Masuk dengan GitHub
            </Link>
            <Link
              href="/proyek/awal/data"
              className="inline-flex items-center rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks no-underline hover:border-[#4a5047]"
            >
              Buka mode coba
            </Link>
          </div>
        )}
      </header>

      <div className="grid gap-3">
        {galat && (
          <div
            role="alert"
            data-testid="galat-proyek"
            className="rounded-panel border border-buruk bg-panel px-[18px] py-3.5 text-[13px] text-buruk"
          >
            {galat}
          </div>
        )}

        {pesan && (
          <div
            role="status"
            data-testid="pesan-proyek"
            className="rounded-panel border border-garis bg-panel px-[18px] py-3.5 text-[13px] text-baik"
          >
            {pesan}
          </div>
        )}

        {gagalHapusLokal && (
          <div
            role="alert"
            data-testid="galat-hapus-lokal"
            className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-awas bg-panel px-[18px] py-3.5 text-[13px] text-awas"
          >
            <span>
              Metadata proyek sudah dihapus di server, tetapi data lokal gagal
              dihapus: {gagalHapusLokal.pesan}
            </span>
            <button
              type="button"
              data-testid="tombol-coba-lagi-hapus-lokal"
              onClick={() => void cobaLagiHapusLokal()}
              className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta"
            >
              Coba lagi hapus data lokal
            </button>
          </div>
        )}

        {memuatAuth ? (
          <div className="rounded-panel bg-panel p-[18px] text-[14px] text-redup">
            Memeriksa status akun...
          </div>
        ) : !pengguna ? (
          <div className="rounded-panel bg-panel p-[18px]">
            <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
              Mode coba tanpa akun
            </h2>
            <p className="m-0 max-w-[64ch] text-[14px] text-redup">
              Kamu belum masuk. Semua fitur data tetap berjalan di browser ini
              tanpa akun. Masuk dengan GitHub jika ingin membuat beberapa proyek
              dan menyimpan metadata terpisah per akun.
            </p>
            {dataCoba.length > 0 && (
              <div className="mt-4 rounded-isi border border-garis bg-naik px-[14px] py-3 text-[13px] text-teks">
                Tersimpan di browser ini (mode coba):{" "}
                {dataCoba.reduce((s, d) => s + d.jumlahVersi, 0)} versi data.{" "}
                <Link
                  href={`/proyek/${dataCoba[0].sumberProyekId}/data`}
                  className="text-lime no-underline hover:underline"
                >
                  Buka data mode coba
                </Link>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Kartu pemindahan data mode coba ke akun */}
            {dataCoba.length > 0 && (
              <div
                data-testid="kartu-migrasi-coba"
                className="rounded-panel border border-lime bg-panel p-[18px]"
              >
                <h2 className="m-0 mb-2 text-[15px] font-semibold text-teks">
                  Ada data mode coba di browser ini
                </h2>
                <p className="m-0 mb-3 text-[13px] text-redup">
                  Kamu bisa memindahkan data mode coba ke akunmu. Hanya metadata
                  proyek dan ringkasan agregat profil yang dikirim ke server;
                  isi berkas CSV tetap disimpan di browser ini.
                </p>

                {dataCoba.map((sumber) => (
                  <div
                    key={sumber.sumberProyekId}
                    className="rounded-isi border border-garis bg-naik p-3 text-[13px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-teks">
                          Ruang coba ({sumber.sumberProyekId})
                        </strong>{" "}
                        <span className="text-redup">
                          ({sumber.jumlahVersi} versi, terbaru:{" "}
                          {sumber.namaTerbaru})
                        </span>
                      </div>

                      {migrasiSumberId !== sumber.sumberProyekId && (
                        <button
                          type="button"
                          data-testid={`tombol-mulai-migrasi-${sumber.sumberProyekId}`}
                          onClick={() => {
                            setMigrasiSumberId(sumber.sumberProyekId);
                            setMigrasiNama(`Proyek ${sumber.namaTerbaru.replace(/\.csv$/i, "")}`);
                            setMigrasiSetuju(false);
                          }}
                          className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta"
                        >
                          Pindahkan ke akun
                        </button>
                      )}
                    </div>

                    {migrasiSumberId === sumber.sumberProyekId && (
                      <div className="mt-3 grid gap-3 border-t border-garis pt-3">
                        <label className="grid gap-1 text-[13px] text-redup">
                          <span>Nama proyek tujuan</span>
                          <input
                            type="text"
                            value={migrasiNama}
                            maxLength={80}
                            data-testid="input-nama-migrasi"
                            onChange={(e) => setMigrasiNama(e.target.value)}
                            className="rounded-tombol border border-garis bg-bidang px-2.5 py-2 text-[13px] text-teks"
                          />
                        </label>

                        <label className="flex items-center gap-2 text-[13px] text-teks">
                          <input
                            type="checkbox"
                            checked={migrasiSetuju}
                            data-testid="cek-setuju-migrasi"
                            onChange={(e) => setMigrasiSetuju(e.target.checked)}
                            className="h-4 w-4 accent-lime"
                          />
                          <span>
                            Saya setuju memindahkan metadata proyek dan profil
                            agregat ke akun ini
                          </span>
                        </label>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={sedangMigrasi || !migrasiSetuju}
                            data-testid="tombol-konfirmasi-migrasi"
                            onClick={() =>
                              void jalankanMigrasi(sumber.sumberProyekId)
                            }
                            className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            {sedangMigrasi
                              ? "Memindahkan..."
                              : "Konfirmasi pindah"}
                          </button>
                          <button
                            type="button"
                            disabled={sedangMigrasi}
                            onClick={() => setMigrasiSumberId(null)}
                            className="rounded-tombol border border-garis bg-bidang px-3 py-1.5 text-[13px] font-medium text-teks"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Form buat proyek baru */}
            <form
              onSubmit={(e) => void tanganiBuatProyek(e)}
              className="rounded-panel bg-panel p-[18px]"
            >
              <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
                Buat proyek baru
              </h2>
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-end">
                <label className="grid gap-1 text-[13px] text-redup">
                  <span>Nama proyek</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="Contoh: Analisis pelanggan"
                    value={namaBaru}
                    data-testid="input-nama-proyek"
                    onChange={(e) => setNamaBaru(e.target.value)}
                    className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[14px] text-teks"
                  />
                </label>

                <label className="grid gap-1 text-[13px] text-redup">
                  <span>Deskripsi singkat (opsional)</span>
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="Tujuan singkat pekerjaan ini"
                    value={deskripsiBaru}
                    data-testid="input-deskripsi-proyek"
                    onChange={(e) => setDeskripsiBaru(e.target.value)}
                    className="rounded-tombol border border-garis bg-naik px-2.5 py-2 text-[14px] text-teks"
                  />
                </label>

                <button
                  type="submit"
                  disabled={sedangSimpan || !namaBaru.trim()}
                  data-testid="tombol-buat-proyek"
                  className="rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Buat proyek
                </button>
              </div>
            </form>

            {/* Daftar proyek milik akun */}
            <div className="rounded-panel bg-panel p-[18px]">
              <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
                Proyek milikmu ({daftarProyek.length})
              </h2>

              {memuatDaftar ? (
                <p className="m-0 text-[14px] text-redup">
                  Memuat daftar proyek...
                </p>
              ) : daftarProyek.length === 0 ? (
                <p
                  data-testid="daftar-proyek-kosong"
                  className="m-0 text-[14px] text-redup"
                >
                  Belum ada proyek. Buat proyek pertamamu lewat formulir di atas
                  untuk mulai menyimpan metadata.
                </p>
              ) : (
                <div className="grid gap-2.5">
                  {daftarProyek.map((proyek) => (
                    <div
                      key={proyek.id}
                      data-testid={`kartu-proyek-${proyek.id}`}
                      className="rounded-isi border border-garis bg-naik p-3.5"
                    >
                      {editId === proyek.id ? (
                        <div className="grid gap-2.5">
                          <input
                            type="text"
                            maxLength={80}
                            value={editNama}
                            aria-label="Ubah nama proyek"
                            data-testid="input-ubah-nama-proyek"
                            onChange={(e) => setEditNama(e.target.value)}
                            className="rounded-tombol border border-garis bg-bidang px-2.5 py-1.5 text-[14px] text-teks"
                          />
                          <input
                            type="text"
                            maxLength={500}
                            value={editDeskripsi}
                            aria-label="Ubah deskripsi proyek"
                            onChange={(e) => setEditDeskripsi(e.target.value)}
                            className="rounded-tombol border border-garis bg-bidang px-2.5 py-1.5 text-[13px] text-teks"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={sedangSimpan || !editNama.trim()}
                              data-testid="tombol-simpan-ubah-proyek"
                              onClick={() => void tanganiSimpanUbah(proyek.id)}
                              className="rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditId(null)}
                              className="rounded-tombol border border-garis bg-bidang px-3 py-1.5 text-[13px] font-medium text-teks"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-semibold text-teks">
                              {proyek.nama}
                            </div>
                            {proyek.deskripsi && (
                              <p className="mt-1 mb-0 text-[13px] text-redup">
                                {proyek.deskripsi}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Link
                              href={`/proyek/${proyek.id}/data`}
                              className="inline-flex items-center rounded-tombol border border-lime bg-lime px-3 py-1.5 text-[13px] font-medium text-tinta no-underline hover:brightness-95"
                            >
                              Buka data
                            </Link>
                            <button
                              type="button"
                              data-testid={`tombol-ubah-${proyek.id}`}
                              onClick={() => {
                                setEditId(proyek.id);
                                setEditNama(proyek.nama);
                                setEditDeskripsi(proyek.deskripsi);
                              }}
                              className="rounded-tombol border border-garis bg-bidang px-3 py-1.5 text-[13px] font-medium text-teks hover:border-[#4a5047]"
                            >
                              Ubah nama
                            </button>
                            <button
                              type="button"
                              data-testid={`tombol-hapus-${proyek.id}`}
                              onClick={() => setKonfirmasiHapusId(proyek.id)}
                              className="rounded-tombol border border-garis bg-bidang px-3 py-1.5 text-[13px] font-medium text-buruk hover:border-buruk"
                            >
                              Hapus
                            </button>
                          </div>
                        </div>
                      )}

                      {konfirmasiHapusId === proyek.id && (
                        <div
                          role="alertdialog"
                          aria-label="Konfirmasi hapus proyek"
                          className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-garis pt-3 text-[13px]"
                        >
                          <span className="text-teks">
                            Hapus proyek &quot;{proyek.nama}&quot; beserta
                            seluruh metadata dan data lokalnya?
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={sedangSimpan}
                              data-testid={`tombol-konfirmasi-hapus-${proyek.id}`}
                              onClick={() =>
                                void tanganiHapusProyek(proyek.id)
                              }
                              className="rounded-tombol border border-buruk bg-buruk px-3 py-1.5 text-[13px] font-medium text-tinta"
                            >
                              Ya, hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setKonfirmasiHapusId(null)}
                              className="rounded-tombol border border-garis bg-bidang px-3 py-1.5 text-[13px] font-medium text-teks"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
