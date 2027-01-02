"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth/KonteksAuth";
import {
  JALUR_IKON,
  ambilIdProyekAktif,
  buatKelompokMenu,
} from "@/lib/navigasi";

interface PropsSidebar {
  terbuka: boolean;
  onTutup: () => void;
}

export function Sidebar({ terbuka, onTutup }: PropsSidebar) {
  const pathname = usePathname();
  const { pengguna, memuat } = useAuth();
  const idProyek = ambilIdProyekAktif(pathname);
  const kelompokMenu = buatKelompokMenu(idProyek);
  const tujuanMasuk =
    pathname && pathname !== "/masuk" && !pathname.startsWith("/auth/")
      ? `/masuk?tujuan=${encodeURIComponent(pathname)}`
      : "/masuk";

  return (
    <nav
      id="sidebar-utama"
      aria-label="Menu utama"
      className="sidebar-utama"
      data-terbuka={terbuka ? "true" : "false"}
    >
      <div className="flex flex-none items-center justify-between px-[10px] pt-1 pb-3">
        <Link
          href="/"
          onClick={onTutup}
          className="inline-flex items-center gap-[10px] text-[18px] font-semibold tracking-[-0.02em] text-teks no-underline"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-5 items-end gap-[2px]"
          >
            <span className="h-[9px] w-1 rounded-[1px] bg-lime" />
            <span className="h-[20px] w-1 rounded-[1px] bg-lime" />
            <span className="h-[14px] w-1 rounded-[1px] bg-lime" />
          </span>
          <span>RacikData</span>
        </Link>

        <button
          type="button"
          onClick={onTutup}
          aria-label="Tutup menu"
          className="tombol-tutup-mobile rounded-tombol border border-garis bg-naik px-2.5 py-1 text-[12px] font-medium text-teks hover:border-[#4a5047]"
        >
          Tutup
        </button>
      </div>

      <div className="sidebar-daftar-menu">
        {kelompokMenu.map((kelompok) => (
          <div key={kelompok.judul} className="flex flex-col gap-[2px]">
            <h2 className="mt-3 mb-1 ml-[10px] mr-[10px] text-[12px] font-medium text-redup">
              {kelompok.judul}
            </h2>
            {kelompok.item.map((item) => {
              const aktif = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onTutup}
                  aria-current={aktif ? "page" : undefined}
                  className={`flex w-full items-center gap-[10px] rounded-tombol px-[10px] py-2 text-left text-[14px] no-underline transition-colors ${
                    aktif
                      ? "bg-naik text-teks"
                      : "text-redup hover:bg-bidang hover:text-teks"
                  }`}
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="h-4 w-4 flex-none"
                  >
                    <path d={JALUR_IKON[item.ikon]} />
                  </svg>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </div>

      <div
        data-testid="sidebar-kotak-akun"
        className="flex-none border-t border-garis pt-3"
      >
        <div className="rounded-isi border border-garis bg-panel px-2.5 py-2 text-[12px]">
          {memuat ? (
            <span className="text-redup">Memeriksa sesi...</span>
          ) : pengguna ? (
            <div className="flex flex-col gap-1">
              <span className="truncate font-medium text-teks">
                {pengguna.user_metadata?.user_name ??
                  pengguna.email ??
                  "Akun GitHub"}
              </span>
              <Link
                href="/pengaturan"
                onClick={onTutup}
                className="text-redup no-underline hover:text-teks"
              >
                Kelola akun atau keluar
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="text-redup">Mode coba tanpa akun</span>
              <Link
                href={tujuanMasuk}
                onClick={onTutup}
                className="font-medium text-lime no-underline hover:underline"
              >
                Masuk dengan GitHub
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
