import { HalamanBersihkanKlien } from "@/components/bersihkan/HalamanBersihkanKlien";

export default async function HalamanBersihkan({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <HalamanBersihkanKlien proyekId={id} />;
}
