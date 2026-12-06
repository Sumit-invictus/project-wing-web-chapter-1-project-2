/**
 * KIIT SocietyDex — Sliding-Window Rate Limiter for Public Edge Endpoints
 */

import { ApiError } from './errors.ts';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs?: number;
  maxRequests?: number;
}

export interface RateLimitResult {
  headers: Record<string, string>;
}

const buckets = new Map<string, RateLimitBucket>();

function extractClientIp(req: Request): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    return forwardedFor.split(',')[0].trim();
  }
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-real-ip') ||
    'unknown-client'
  );
}

export function enforceRateLimit(
  req: Request,
  options: RateLimitOptions = {}
): RateLimitResult {
  const windowMs = options.windowMs ?? 60_000; // 1 minute window
  const maxRequests = options.maxRequests ?? 60; // 60 requests/min per IP
  const now = Date.now();

  // Periodic cleanup of expired buckets to keep memory compact
  if (buckets.size > 1000) {
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }

  const clientIp = extractClientIp(req);
  const routeKey = new URL(req.url).pathname;
  const bucketKey = `${clientIp}:${routeKey}`;

  let bucket = buckets.get(bucketKey);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(bucketKey, bucket);
  }

  bucket.count += 1;
  const remaining = Math.max(0, maxRequests - bucket.count);
  const resetSeconds = Math.ceil((bucket.resetAt - now) / 1000);

  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(maxRequests),
    'X-RateLimit-Remaining': String(remaining),
    'X-RateLimit-Reset': String(resetSeconds),
  };

  if (bucket.count > maxRequests) {
    throw new ApiError(
      429,
      `Rate limit exceeded. Try again in ${resetSeconds} seconds.`,
      'RATE_LIMIT_EXCEEDED'
    );
  }

  return { headers };
}
