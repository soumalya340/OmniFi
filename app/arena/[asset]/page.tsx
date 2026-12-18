import { ArenaView } from "@/components/omnifi/arena";
import { TOKENS } from "@/lib/omnifi/constants";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export function generateStaticParams() {
  return TOKENS.map((t) => ({ asset: t.id }));
}

async function Trade({
  params,
  searchParams,
}: {
  params: Promise<{ asset: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { asset } = await params;
  const query = await searchParams;
  if (!TOKENS.some((t) => t.id === asset)) notFound();
  return <ArenaView mode="trade" asset={asset} query={query} />;
}

export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ asset: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <Trade params={params} searchParams={searchParams} />
    </Suspense>
  );
}
