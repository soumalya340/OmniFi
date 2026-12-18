import { PerpPlanner } from "@/components/omnifi/perp-planner";
import { Suspense } from "react";

async function Planner({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return <PerpPlanner initialQuery={query} />;
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={null}>
      <Planner searchParams={searchParams} />
    </Suspense>
  );
}
