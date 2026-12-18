export type RankableMarket = {
  venue?: string;
  funding: number | null;
  basis: number | null;
  interest?: number | null;
  volume?: number | null;
  traded: number | null;
};
export type PerpSort = "funding" | "basis" | "volume" | "interest";

export function rankMarkets<T extends RankableMarket>(rows: T[], side: "long" | "short", sort: PerpSort, now: number) {
  const sign = side === "long" ? -1 : 1;
  const score = (row: T) => {
    if (row[sort] == null) return -Infinity;
    if (sort === "funding") return sign * (row.funding as number);
    if (sort === "basis") return -Math.abs(row.basis as number);
    return row[sort] as number;
  };
  return rows
    .map((row) => ({
      ...row,
      recent: (row.traded ?? 0) > 0 && (row.traded as number) * 1000 <= now && now - (row.traded as number) * 1000 <= 900_000,
      cashFlow: row.funding == null ? null : sign * row.funding,
    }))
    .sort(
      (a, b) =>
        Number(b.recent) - Number(a.recent) ||
        score(b) - score(a) ||
        (b.volume ?? 0) - (a.volume ?? 0) ||
        (a.venue ?? "").localeCompare(b.venue ?? ""),
    );
}
