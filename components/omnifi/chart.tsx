"use client";

import { useEffect, useRef } from "react";
import { drawChart, type Candle } from "@/lib/omnifi/candles";

export function CandleChart({
  candles,
  liq,
  className,
}: {
  candles: Candle[];
  liq?: number;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) drawChart(ref.current, candles, liq ?? NaN);
  }, [candles, liq]);
  return <svg ref={ref} className={className ?? "t-chart"} />;
}
