import { BerandaProyekKlien } from "@/components/data/BerandaProyekKlien";

interface PropsHalamanBerandaProyek {
  params: Promise<{ id: string }>;
}

export default async function HalamanBerandaProyek({
  params,
}: PropsHalamanBerandaProyek) {
  const { id } = await params;
  return <BerandaProyekKlien proyekId={id} />;
}
