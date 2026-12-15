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

const UPSTASH_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  return 0
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return 1
`;

async function upstashAllow(url: string, token: string, key: string, limit: number, now: number): Promise<boolean> {
  const redisKey = `briefready:rl:${key}`;
  const member = `${now}-${Math.random().toString(36).slice(2)}`;
  const response = await fetch(url.replace(/\/$/, ""), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(1500),
    body: JSON.stringify([
      "EVAL", UPSTASH_SCRIPT, "1", redisKey,
      String(now), String(WINDOW), String(limit), member,
    ]),
  });
  if (!response.ok) throw new Error("upstash_http");
  const body = await response.json() as { result?: unknown };
  return Number(body?.result) === 1;
}

/**
 * Sliding-window rate limit. Uses Upstash Redis REST when configured
 * (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN), otherwise the
 * in-memory limiter. Any Upstash failure falls back seamlessly in-memory.
 */
export async function allowRequest(
  key: string,
  limit = Number(process.env.RATE_LIMIT_PER_MINUTE) || 8,
  now = Date.now(),
): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    try {
      return await upstashAllow(url, token, key, limit, now);
    } catch {
      // Never fail closed on Redis trouble; use the per-instance limiter as a speed bump.
    }
  }
  return allow(key, limit, now);
}
