import type { HlCandle } from "@/lib/omnifi/hyperliquid";

const price = (value: number) =>
  Number.isFinite(value) && value > 0
    ? `$${value.toLocaleString("en-US", { minimumFractionDigits: value < 0.001 ? 8 : value < 1 ? 4 : 2, maximumFractionDigits: value < 0.001 ? 8 : value < 1 ? 4 : 2 })}`
    : "—";

/** Hyperliquid trade candles with volume and the current mark price. */
export function ArenaChart({ candles, mark: markPrice, frame }: { candles: HlCandle[]; mark?: number; frame: string }) {
  const rows = candles.slice(-88);
  if (rows.length < 2) {
    return (
      <div className="paper-chart-empty" role="status">
        Loading {frame} candles…
      </div>
    );
  }
  const min = Math.min(...rows.map((row) => row.low));
  const max = Math.max(...rows.map((row) => row.high));
  const pad = (max - min || max * 0.01) * 0.08;
  const span = max - min + pad * 2;
  const y = (value: number) => 12 + ((max + pad - value) / span) * 232;
  const x = (index: number) => 12 + (index * 896) / rows.length;
  const width = Math.max(2, (896 / rows.length) * 0.62);
  const maxVolume = Math.max(1, ...rows.map((row) => row.volume));
  const last = rows[rows.length - 1];
  const mark = markPrice && markPrice > 0 ? markPrice : last.close;
  return (
    <div className="paper-chart-wrap">
      <svg className="paper-chart" viewBox="0 0 1000 330" preserveAspectRatio="none" role="img" aria-label={`${frame} ${rows.length} market candles, last close ${price(last.close)}`}>
        {[0, 1, 2, 3, 4].map((i) => {
          const value = max + pad - (i * span) / 4;
          return (
            <g key={i}>
              <line x1="0" x2="920" y1={y(value)} y2={y(value)} className="paper-gridline" />
              <text x="930" y={y(value) + 4} className="paper-axis">
                {price(value)}
              </text>
            </g>
          );
        })}
        {rows.map((row, i) => {
          const fill = row.close >= row.open ? "var(--t-green)" : "var(--t-red)";
          const cx = x(i) + width / 2;
          return (
            <g key={row.time} fill={fill}>
              <rect x={cx - 0.5} y={y(row.high)} width="1" height={Math.max(1, y(row.low) - y(row.high))} />
              <rect x={x(i)} y={y(Math.max(row.open, row.close))} width={width} height={Math.max(2, Math.abs(y(row.open) - y(row.close)))} />
              <rect x={x(i)} y={294 - (row.volume / maxVolume) * 40} width={width} height={(row.volume / maxVolume) * 40} opacity=".45" />
            </g>
          );
        })}
        {mark >= min - pad && mark <= max + pad ? (
          <>
            <line x1="0" x2="920" y1={y(mark)} y2={y(mark)} className="paper-markline" />
            <rect x="922" y={y(mark) - 10} width="76" height="20" fill="var(--t-key)" />
            <text x="930" y={y(mark) + 4} className="paper-marklabel">
              {price(mark)}
            </text>
          </>
        ) : null}
      </svg>
      <div className="paper-chart-times">
        <span>{new Date(rows[0].time).toLocaleString()}</span>
        <span>{new Date(last.time).toLocaleString()}</span>
      </div>
    </div>
  );
}
