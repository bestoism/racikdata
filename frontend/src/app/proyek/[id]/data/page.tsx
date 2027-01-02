import { HalamanDataKlien } from "@/components/data/HalamanDataKlien";

interface PropsHalamanData {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ contoh?: string }>;
}

export default async function HalamanData({
  params,
  searchParams,
}: PropsHalamanData) {
  const { id } = await params;
  const query = await searchParams;

  return (
    <HalamanDataKlien
      proyekId={id}
      muatContohOtomatis={query.contoh === "1"}
    />
  );
}
