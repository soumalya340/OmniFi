"use client";

import { Shell } from "@/components/omnifi/shell";
import { OmniFiProvider } from "@/lib/omnifi/store";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <OmniFiProvider>
      <Shell>{children}</Shell>
    </OmniFiProvider>
  );
}
