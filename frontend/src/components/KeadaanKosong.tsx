import Link from "next/link";

interface AksiTautan {
  label: string;
  href: string;
}

interface PropsKeadaanKosong {
  judulLayar: string;
  deskripsiLayar: string;
  judulKosong: string;
  penjelasanKosong: string;
  langkahBerikutnya: string;
  aksiUtama?: AksiTautan;
  aksiSekunder?: AksiTautan;
  labelAksiTertunda?: string;
}

export function KeadaanKosong({
  judulLayar,
  deskripsiLayar,
  judulKosong,
  penjelasanKosong,
  langkahBerikutnya,
  aksiUtama,
  aksiSekunder,
  labelAksiTertunda,
}: PropsKeadaanKosong) {
  return (
    <section aria-labelledby="judul-layar">
      <header className="mb-[18px] flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="judul-layar"
            className="m-0 mb-1.5 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em] text-teks"
          >
            {judulLayar}
          </h1>
          <p className="m-0 max-w-[62ch] text-[14px] text-redup">
            {deskripsiLayar}
          </p>
        </div>

        {(aksiUtama || aksiSekunder || labelAksiTertunda) && (
          <div className="flex flex-wrap gap-2">
            {aksiUtama && (
              <Link
                href={aksiUtama.href}
                className="inline-flex items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta no-underline hover:brightness-95"
              >
                {aksiUtama.label}
              </Link>
            )}
            {!aksiUtama && labelAksiTertunda && (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="inline-flex cursor-not-allowed items-center rounded-tombol border border-lime bg-lime px-[14px] py-[9px] text-[14px] font-medium text-tinta opacity-45"
              >
                {labelAksiTertunda}
              </button>
            )}
            {aksiSekunder && (
              <Link
                href={aksiSekunder.href}
                className="inline-flex items-center rounded-tombol border border-garis bg-naik px-[14px] py-[9px] text-[14px] font-medium text-teks no-underline hover:border-[#4a5047]"
              >
                {aksiSekunder.label}
              </Link>
            )}
          </div>
        )}
      </header>

      <div className="grid gap-3">
        <div className="rounded-panel bg-panel p-[18px]">
          <h2 className="m-0 mb-3 text-[15px] font-semibold text-teks">
            {judulKosong}
          </h2>
          <p className="m-0 max-w-[64ch] text-[14px] text-redup">
            {penjelasanKosong}
          </p>

          <div className="mt-4 rounded-isi border border-garis bg-naik px-[14px] py-3">
            <p className="m-0 text-[13px] font-medium text-teks">
              Langkah berikutnya
            </p>
            <p className="mt-1 mb-0 text-[13px] text-redup">
              {langkahBerikutnya}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
