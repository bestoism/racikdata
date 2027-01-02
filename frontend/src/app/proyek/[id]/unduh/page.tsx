import { HalamanUnduhKlien } from "@/components/unduh/HalamanUnduhKlien";

interface PropsHalamanUnduh {
  params: Promise<{ id: string }>;
}

export default async function HalamanUnduh({ params }: PropsHalamanUnduh) {
  const { id } = await params;
  return <HalamanUnduhKlien proyekId={id} />;
}
