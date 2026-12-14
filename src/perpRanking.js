export function rankMarkets(rows, side, sort, now) {
  const sign = side === 'long' ? -1 : 1;
  const score = row => {
    if (row[sort] == null) return -Infinity;
    if (sort === 'funding') return sign * row.funding;
    if (sort === 'basis') return -Math.abs(row.basis);
    return row[sort];
  };
  return rows.map(row => ({
    ...row,
    recent: row.traded > 0 && row.traded * 1000 <= now && now - row.traded * 1000 <= 900_000,
    cashFlow: row.funding == null ? null : sign * row.funding,
  })).sort((a, b) => Number(b.recent) - Number(a.recent) || score(b) - score(a)
    || b.volume - a.volume || a.venue.localeCompare(b.venue));
}
