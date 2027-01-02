import { notFound } from "next/navigation";
import { connection } from "next/server";
import { UjiMesinKlien } from "./UjiMesinKlien";

export const dynamic = "force-dynamic";

export default async function HalamanUjiMesin() {
  await connection();

  const aktif =
    process.env.NODE_ENV !== "production" ||
    process.env.AKTIFKAN_HALAMAN_UJI === "1";

  if (!aktif) {
    notFound();
  }

  return <UjiMesinKlien />;
}
