export const fmt = (n: number, d = 2) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })
    : "—";

export const absFmt = (n: number, d = 2) => fmt(Math.abs(n), d);

export const sgn = (n: number, d = 2) =>
  Number.isFinite(n) ? `${n > 0 ? "+" : n < 0 ? "−" : ""}${absFmt(n, d)}` : "—";

export const money = (n: number) => (Number.isFinite(n) ? `${fmt(n)} USDC` : "—");

export const usd = (n: number) =>
  Number.isFinite(n)
    ? new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(n)
    : "—";

export const pct = (n: number) =>
  Number.isFinite(n) ? `${n > 0 ? "+" : n < 0 ? "−" : ""}${absFmt(n)}%` : "—";

export const tone = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "" : n > 0 ? "g" : n < 0 ? "r" : "";

export const digits = (v: number) => (v < 0.0001 ? 10 : v < 1 ? 6 : v < 10 ? 4 : 2);

export const px = (v: number) =>
  Number.isFinite(v) && v >= 0 ? fmt(v, digits(v)) : "—";

export const amt = (n: number | null | undefined) =>
  Number.isFinite(n) ? `${(n as number) < 0 ? "−" : ""}$${fmt(Math.abs(n as number))}` : "—";

export const when = (t: number | undefined) =>
  Number.isFinite(t)
    ? new Date(t as number).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : "—";

export const remain = (ms: number) =>
  `${Math.floor(Math.max(0, ms) / 60000)}:${String(
    Math.floor((Math.max(0, ms) % 60000) / 1000),
  ).padStart(2, "0")}`;
