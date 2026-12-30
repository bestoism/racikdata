"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";

interface PropsKerangkaAplikasi {
  children: ReactNode;
}

export function KerangkaAplikasi({ children }: PropsKerangkaAplikasi) {
  const [sidebarTerbuka, setSidebarTerbuka] = useState(false);
  const tombolMenuRef = useRef<HTMLButtonElement>(null);

  const tutupSidebar = useCallback(() => {
    setSidebarTerbuka(false);
  }, []);

  useEffect(() => {
    if (!sidebarTerbuka) {
      return;
    }

    const tanganiTombol = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSidebarTerbuka(false);
        tombolMenuRef.current?.focus();
      }
    };

    window.addEventListener("keydown", tanganiTombol);
    return () => {
      window.removeEventListener("keydown", tanganiTombol);
    };
  }, [sidebarTerbuka]);

  return (
    <div className="kerangka-aplikasi">
      <div
        aria-hidden="true"
        className="lapis-gelap-mobile"
        data-terbuka={sidebarTerbuka ? "true" : "false"}
        onClick={tutupSidebar}
      />

      <Sidebar terbuka={sidebarTerbuka} onTutup={tutupSidebar} />

      <main className="area-kerja">
        <button
          ref={tombolMenuRef}
          type="button"
          aria-expanded={sidebarTerbuka}
          aria-controls="sidebar-utama"
          onClick={() => setSidebarTerbuka((sebelumnya) => !sebelumnya)}
          className="tombol-menu-mobile rounded-tombol border border-garis bg-naik px-[10px] py-[5px] text-[13px] font-medium text-teks hover:border-[#4a5047]"
        >
          Buka menu
        </button>

        {children}
      </main>
    </div>
  );
}
