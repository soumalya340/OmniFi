const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

/** Compact dollars such as $1.2M; a dash for anything that is not a number. */
export const usd = (n: number) => (Number.isFinite(n) ? compact.format(n) : "—");
