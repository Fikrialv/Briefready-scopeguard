import { afterEach, describe, expect, it, vi } from "vitest";
import { allowRequest } from "@/lib/server/rateLimit";

const ENV_KEYS = ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "RATE_LIMIT_PER_MINUTE"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("rateLimit Upstash sliding window with in-memory fallback", () => {
  it("uses Upstash Redis REST when configured and respects its result", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.test/";
    process.env.UPSTASH_REDIS_REST_TOKEN = "redis-token";
    const bodies: unknown[] = [];
    const mock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return {
        ok: true,
        json: async () => ({ result: bodies.length === 1 ? 1 : 0 }),
      } as unknown as Response;
    });
    vi.stubGlobal("fetch", mock);

    await expect(allowRequest("upstash-key", 2, 5000)).resolves.toBe(true);
    await expect(allowRequest("upstash-key", 2, 5000)).resolves.toBe(false);
    expect(mock).toHaveBeenCalledTimes(2);
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://redis.test");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer redis-token");
    const cmd = bodies[0] as string[];
    expect(cmd.slice(0, 7)).toEqual(["EVAL", expect.any(String), "1", "briefready:rl:upstash-key", "5000", "60000", "2"]);
  });

  it("falls back seamlessly to the in-memory limiter when Upstash fails", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
    process.env.UPSTASH_REDIS_REST_TOKEN = "redis-token";
    const mock = vi.fn(async () => { throw new Error("network down"); });
    vi.stubGlobal("fetch", mock);
    const key = `fallback-${Date.now()}-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await allowRequest(key, 2, 10_000));
    expect(results).toEqual([true, true, false]);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it("falls back when Upstash returns a non-OK HTTP status", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
    process.env.UPSTASH_REDIS_REST_TOKEN = "redis-token";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }) as unknown as Response));
    const key = `fallback-http-${Date.now()}-${Math.random()}`;
    await expect(allowRequest(key, 1, 20_000)).resolves.toBe(true);
    await expect(allowRequest(key, 1, 20_000)).resolves.toBe(false);
  });
});
