import { HalamanModelKlien } from "@/components/model/HalamanModelKlien";

export default async function HalamanLatihModel({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <HalamanModelKlien proyekId={id} />;
}
