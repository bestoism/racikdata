import { HalamanKontrakKlien } from "@/components/kontrak/HalamanKontrakKlien";

interface PropsHalamanKontrak {
  params: Promise<{ id: string }>;
}

export default async function HalamanKontrak({ params }: PropsHalamanKontrak) {
  const { id } = await params;
  return <HalamanKontrakKlien proyekId={id} />;
}
