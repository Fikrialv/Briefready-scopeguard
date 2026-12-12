/** In-memory sliding window. Per server instance only: a speed bump, not a quota guarantee. */
const hits = new Map<string, number[]>();
const WINDOW = 60_000;

export function allow(key: string, limit = Number(process.env.RATE_LIMIT_PER_MINUTE) || 8, now = Date.now()): boolean {
  if (hits.size > 5_000) hits.clear();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  hits.set(key, [...recent, now]);
  return true;
}
