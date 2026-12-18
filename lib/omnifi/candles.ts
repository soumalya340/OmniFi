import { px } from "./format";

export type Candle = { o: number; h: number; l: number; c: number; v: number; t: number };

export function makeCandles(last: number, n = 120): Candle[] {
  let p = last / 0.96;
  const a: Candle[] = [];
  let seed = (last * 100) | 0;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < n; i++) {
    const o = p;
    const c = Math.max(last * 0.7, o + (rnd() - 0.48) * last * 0.012);
    a.push({
      o,
      h: Math.max(o, c) + rnd() * last * 0.004,
      l: Math.min(o, c) - rnd() * last * 0.004,
      c,
      v: 5 + rnd() * 40,
      t: Date.now() - (n - i) * 3600000,
    });
    p = c;
  }
  const k = last / a[a.length - 1].c;
  return a.map((x) => ({ o: x.o * k, h: x.h * k, l: x.l * k, c: x.c * k, v: x.v, t: x.t }));
}

export function drawChart(svg: SVGSVGElement, candles: Candle[], liq: number) {
  if (!svg || !candles?.length) return null;
  const cs = getComputedStyle(document.documentElement);
  const V = (n: string) => cs.getPropertyValue(n).trim();
  const A = V("--t-key");
  const BG = V("--t-bg");
  const DM = V("--t-dim");
  const GR = V("--t-row");
  const UP = V("--t-green");
  const DN = V("--t-red");
  const W = svg.clientWidth || 1100;
  const H = 330;
  const R = 72;
  const VB = 50;
  const ph = H - VB - 24;
  const hi = Math.max(...candles.map((c) => c.h));
  const lo = Math.min(...candles.map((c) => c.l));
  const y = (v: number) => 8 + ((hi - v) / (hi - lo || 1)) * (ph - 8);
  const cw = (W - R) / candles.length;
  const vmax = Math.max(...candles.map((c) => c.v)) || 1;
  let h = "";
  const step = Number(((hi - lo) / 5).toPrecision(1)) || (hi - lo) / 5;
  for (let v = lo; v <= hi + step / 2; v += step) {
    h += `<line x1="0" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${GR}" stroke-dasharray="2 4"/><text x="${W - R + 8}" y="${y(v) + 4}" fill="${DM}" font-size="11">${px(v)}</text>`;
  }
  candles.forEach((c, i) => {
    const x = i * cw + cw / 2;
    const col = c.c >= c.o ? UP : DN;
    h += `<line x1="${x}" x2="${x}" y1="${y(c.h)}" y2="${y(c.l)}" stroke="${col}"/><rect x="${x - cw * 0.32}" y="${y(Math.max(c.o, c.c))}" width="${Math.max(1, cw * 0.64)}" height="${Math.max(1, Math.abs(y(c.o) - y(c.c)))}" fill="${col}"/>`;
    h += `<rect x="${x - cw * 0.32}" y="${H - 24 - (c.v / vmax) * VB}" width="${Math.max(1, cw * 0.64)}" height="${(c.v / vmax) * VB}" fill="${col}" opacity=".35"/>`;
  });
  const last = candles[candles.length - 1];
  h += `<line x1="0" x2="${W - R}" y1="${y(last.c)}" y2="${y(last.c)}" stroke="${A}" stroke-dasharray="3 3"/><rect x="${W - R + 2}" y="${y(last.c) - 9}" width="${R - 6}" height="18" fill="${A}"/><text x="${W - R + 8}" y="${y(last.c) + 4}" fill="${BG}" font-size="11">${px(last.c)}</text>`;
  if (liq > lo && liq < hi)
    h += `<line x1="0" x2="${W - R}" y1="${y(liq)}" y2="${y(liq)}" stroke="${DN}" stroke-dasharray="6 4"/><text x="6" y="${y(liq) - 5}" fill="${DN}" font-size="11">liq ${px(liq)}</text>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = `<g font-family="var(--font-jetbrains), monospace">${h}</g>`;
  return last;
}

export function signalsFrom(candles: Candle[]) {
  const closes = candles.map((c) => c.c);
  if (closes.length < 61) return [];
  const last = closes[closes.length - 1];
  const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const recent = avg(closes.slice(-30));
  const older = avg(closes.slice(-60, -30));
  const change = (last / closes[closes.length - 61] - 1) * 100;
  return [
    { name: "price", up: change >= 0, value: `${Math.abs(change).toFixed(2)}% ${change >= 0 ? "up" : "down"}` },
    { name: "trend", up: recent >= older, value: recent >= older ? "rising" : "falling" },
    { name: "average", up: last >= recent, value: last >= recent ? "above avg" : "below avg" },
    { name: "long move", up: last >= closes[closes.length - 21], value: last >= closes[closes.length - 21] ? "rising" : "falling" },
    { name: "short move", up: last >= closes[closes.length - 6], value: last >= closes[closes.length - 6] ? "rising" : "falling" },
  ];
}
