import { HalamanPrediksiKlien } from "@/components/prediksi/HalamanPrediksiKlien";

interface PropsHalamanPrediksi {
  params: Promise<{ id: string }>;
}

export default async function HalamanPrediksi({
  params,
}: PropsHalamanPrediksi) {
  const { id } = await params;
  return <HalamanPrediksiKlien proyekId={id} />;
}
