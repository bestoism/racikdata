"use client";

import type { User } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  PEMILIK_COBA,
  hapusSemuaDataPemilik,
} from "@/lib/penyimpanan/indexeddb";
import { hapusHasilPrediksiMemori } from "@/lib/prediksi/memori";
import { ambilKlienSupabase } from "@/lib/supabase/klien";

export interface NilaiKonteksAuth {
  pengguna: User | null;
  pemilikId: string;
  memuat: boolean;
  supabaseTersedia: boolean;
  keluar: (opsi: { hapusDataLokal: boolean }) => Promise<{
    galatLokal?: string;
  }>;
  segarkanSesi: () => Promise<void>;
}

const KonteksAuth = createContext<NilaiKonteksAuth>({
  pengguna: null,
  pemilikId: PEMILIK_COBA,
  memuat: false,
  supabaseTersedia: false,
  keluar: async () => ({}),
  segarkanSesi: async () => {},
});

export function PenyediaAuth({ children }: { children: ReactNode }) {
  const [pengguna, setPengguna] = useState<User | null>(null);
  const [memuat, setMemuat] = useState<boolean>(true);
  const [supabaseTersedia, setSupabaseTersedia] = useState<boolean>(false);

  const segarkanSesi = useCallback(async () => {
    const klien = ambilKlienSupabase();
    if (!klien) {
      setSupabaseTersedia(false);
      setPengguna(null);
      setMemuat(false);
      return;
    }

    setSupabaseTersedia(true);
    try {
      const { data } = await klien.auth.getSession();
      setPengguna(data.session?.user ?? null);
    } catch {
      setPengguna(null);
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    let aktif = true;
    const klien = ambilKlienSupabase();

    if (!klien) {
      Promise.resolve().then(() => {
        if (aktif) {
          setSupabaseTersedia(false);
          setPengguna(null);
          setMemuat(false);
        }
      });
      return () => {
        aktif = false;
      };
    }

    klien.auth
      .getSession()
      .then(({ data }) => {
        if (aktif) {
          setSupabaseTersedia(true);
          setPengguna(data.session?.user ?? null);
        }
      })
      .catch(() => {
        if (aktif) {
          setSupabaseTersedia(true);
          setPengguna(null);
        }
      })
      .finally(() => {
        if (aktif) {
          setMemuat(false);
        }
      });

    const { data: langganan } = klien.auth.onAuthStateChange(
      (_event, sesi) => {
        if (aktif) {
          hapusHasilPrediksiMemori();
          setSupabaseTersedia(true);
          setPengguna(sesi?.user ?? null);
          setMemuat(false);
        }
      },
    );

    return () => {
      aktif = false;
      langganan.subscription.unsubscribe();
    };
  }, []);

  const keluar = useCallback(
    async (opsi: {
      hapusDataLokal: boolean;
    }): Promise<{ galatLokal?: string }> => {
      const idSaatIni = pengguna?.id;
      let galatLokal: string | undefined;

      if (opsi.hapusDataLokal && idSaatIni) {
        try {
          await hapusSemuaDataPemilik(idSaatIni);
        } catch {
          galatLokal =
            "Sesi berhasil keluar, tetapi data lokal di browser ini gagal dihapus.";
        }
      }

      const klien = ambilKlienSupabase();
      if (klien) {
        try {
          await klien.auth.signOut({ scope: "local" });
        } catch {
          // Tetap kosongkan state sesi lokal walau jaringan gagal.
        }
      }

      hapusHasilPrediksiMemori();
      setPengguna(null);
      return galatLokal ? { galatLokal } : {};
    },
    [pengguna],
  );

  const pemilikId = pengguna?.id ?? PEMILIK_COBA;

  return (
    <KonteksAuth.Provider
      value={{
        pengguna,
        pemilikId,
        memuat,
        supabaseTersedia,
        keluar,
        segarkanSesi,
      }}
    >
      {children}
    </KonteksAuth.Provider>
  );
}

export function useAuth(): NilaiKonteksAuth {
  return useContext(KonteksAuth);
}
