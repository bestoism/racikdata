import { CallbackAuthKlien } from "@/components/auth/CallbackAuthKlien";

interface PropsCallbackAuth {
  searchParams: Promise<{
    code?: string;
    error?: string;
    error_description?: string;
    tujuan?: string;
  }>;
}

export default async function HalamanCallbackAuth({
  searchParams,
}: PropsCallbackAuth) {
  const query = await searchParams;
  return (
    <CallbackAuthKlien
      code={query.code}
      errorParam={query.error}
      errorDescription={query.error_description}
      tujuanMentah={query.tujuan}
    />
  );
}
