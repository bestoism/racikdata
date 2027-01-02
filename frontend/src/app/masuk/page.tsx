import { HalamanMasukKlien } from "@/components/auth/HalamanMasukKlien";

interface PropsHalamanMasuk {
  searchParams: Promise<{ tujuan?: string }>;
}

export default async function HalamanMasuk({
  searchParams,
}: PropsHalamanMasuk) {
  const query = await searchParams;
  return <HalamanMasukKlien tujuanMentah={query.tujuan} />;
}
