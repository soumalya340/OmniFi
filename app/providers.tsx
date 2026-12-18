"use client";

import { Shell } from "@/components/omnifi/shell";
import { MarketProvider } from "@/lib/omnifi/market";
import { OmniFiProvider } from "@/lib/omnifi/store";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <OmniFiProvider>
      <MarketProvider>
        <Shell>{children}</Shell>
      </MarketProvider>
    </OmniFiProvider>
  );
}
