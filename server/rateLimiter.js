/**
 * Pluggable rate-limiter interface for `/api/ai`:
 * - Default: in-memory limiter (fixes active-bucket deletion bug when window expires while requests are in-flight).
 * - Production distributed option: Upstash Redis / Vercel KV REST API via env vars
 *   (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` + `KV_REST_API_TOKEN`).
 */

export function createMemoryRateLimiter({
  maxRequests = 12,
  maxConcurrent = 2,
  windowMs = 60_000,
  now = Date.now,
} = {}) {
  const usage = new Map();

  const sweep = (time) => {
    for (const [id, bucket] of usage) {
      if (bucket.reset <= time) {
        if (bucket.active > 0) {
          // SEC-05: Keep active concurrency count intact while renewing the rate window.
          bucket.count = 0;
          bucket.reset = time + windowMs;
        } else {
          usage.delete(id);
        }
      }
    }
  };

  return {
    async acquire(uid) {
      const time = now();
      sweep(time);
      let bucket = usage.get(uid);
      if (!bucket) {
        bucket = { count: 0, reset: time + windowMs, active: 0 };
        usage.set(uid, bucket);
      } else if (bucket.reset <= time) {
        bucket.count = 0;
        bucket.reset = time + windowMs;
      }

      if (bucket.count >= maxRequests || bucket.active >= maxConcurrent) {
        const retryAfter = Math.max(1, Math.ceil((bucket.reset - time) / 1000));
        return { allowed: false, retryAfter };
      }

      bucket.count += 1;
      bucket.active += 1;
      return { allowed: true };
    },

    async release(uid) {
      const bucket = usage.get(uid);
      if (!bucket) return;
      bucket.active = Math.max(0, bucket.active - 1);
      if (bucket.active === 0 && bucket.reset <= now()) {
        usage.delete(uid);
      }
    },
  };
}

export function createUpstashRateLimiter({
  url,
  token,
  maxRequests = 12,
  maxConcurrent = 2,
  windowMs = 60_000,
  activeTtlMs = 70_000,
  fetchImpl = fetch,
  fallback,
}) {
  const baseUrl = String(url).replace(/\/+$/, '');
  const pipeline = async (commands) => {
    const res = await fetchImpl(`${baseUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Rate-limit store error: ${res.status}`);
    return res.json();
  };

  return {
    async acquire(uid) {
      const safeUid = encodeURIComponent(String(uid));
      const reqKey = `rl:2x18:ai:req:${safeUid}`;
      const actKey = `rl:2x18:ai:act:${safeUid}`;
      try {
        const results = await pipeline([
          ['INCR', reqKey],
          ['PTTL', reqKey],
          ['INCR', actKey],
          ['PEXPIRE', actKey, String(activeTtlMs)],
        ]);
        const count = Number(results?.[0]?.result ?? 0);
        const ttl = Number(results?.[1]?.result ?? -1);
        const active = Number(results?.[2]?.result ?? 0);

        if (count === 1 || ttl < 0) {
          await pipeline([['PEXPIRE', reqKey, String(windowMs)]]);
        }

        if (count > maxRequests || active > maxConcurrent) {
          await pipeline([['DECR', actKey]]).catch(() => {});
          const retryAfter = ttl > 0 ? Math.max(1, Math.ceil(ttl / 1000)) : Math.ceil(windowMs / 1000);
          return { allowed: false, retryAfter };
        }
        return { allowed: true };
      } catch {
        // Degrade safely to local in-memory guard if distributed Redis is temporarily unreachable
        return fallback.acquire(uid);
      }
    },

    async release(uid) {
      const safeUid = encodeURIComponent(String(uid));
      const actKey = `rl:2x18:ai:act:${safeUid}`;
      try {
        const results = await pipeline([['DECR', actKey]]);
        if (Number(results?.[0]?.result ?? 0) <= 0) {
          await pipeline([['DEL', actKey]]).catch(() => {});
        }
      } catch {
        await fallback.release(uid);
      }
    },
  };
}

export function createRateLimiterFromEnv({ env = process.env, fetchImpl = fetch, now = Date.now } = {}) {
  const memory = createMemoryRateLimiter({ now });
  const upstashUrl = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (upstashUrl && upstashToken) {
    return createUpstashRateLimiter({
      url: upstashUrl,
      token: upstashToken,
      fetchImpl,
      fallback: memory,
    });
  }
  return memory;
}
