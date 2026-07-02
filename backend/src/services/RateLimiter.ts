import { RedisService } from './RedisService';

export interface RateLimitResult {
  allowed: boolean;
  currentCount: number;
  limit: number;
  windowMs: number;
  retryAfterMs: number;
}

export class RateLimiter {
  private redisService: RedisService;
  private keyPrefix = 'ratelimit:';

  constructor() {
    this.redisService = RedisService.getInstance();
  }

  /**
   * Evaluates if a request is allowed under the sliding window rate limit.
   * Uses a Redis Sorted Set (ZSET) to track request timestamps.
   * 
   * @param limitKey The identifier for the rate limit (e.g., 'worker-pull' or 'ip-address')
   * @param limit Maximum number of requests allowed in the window
   * @param windowMs Duration of the sliding window in milliseconds
   */
  public async limit(
    limitKey: string,
    limit: number,
    windowMs: number
  ): Promise<RateLimitResult> {
    const client = this.redisService.getClient();
    const key = `${this.keyPrefix}${limitKey}`;
    const now = Date.now();
    const windowStart = now - windowMs;
    
    // To ensure unique members in the Sorted Set, we append a random suffix to the timestamp
    const member = `${now}:${Math.random().toString(36).substring(2, 7)}`;

    try {
      // Execute multi-transaction to ensure atomicity
      const multi = client.multi();
      
      // 1. Remove timestamps older than the sliding window start
      multi.zRemRangeByScore(key, '-inf', windowStart);
      
      // 2. Count the number of requests in the current sliding window
      multi.zCard(key);
      
      // Execute first parts of transaction
      const replies = await multi.exec();
      
      // zCard returns the count as the second element (replies[1])
      const currentCount = Number(replies[1]) || 0;

      if (currentCount < limit) {
        // Under limit: add current timestamp member and set key expiration
        const updateMulti = client.multi();
        updateMulti.zAdd(key, { score: now, value: member });
        // Set expiry slightly longer than window to clean up unused keys
        updateMulti.expire(key, Math.ceil(windowMs / 1000) + 1);
        await updateMulti.exec();

        return {
          allowed: true,
          currentCount: currentCount + 1,
          limit,
          windowMs,
          retryAfterMs: 0,
        };
      } else {
        // Over limit: calculate time when the oldest request falls out of the window
        // Get the oldest request score (timestamp)
        const oldestArray = await client.zRangeWithScores(key, 0, 0);
        let retryAfterMs = windowMs;

        if (oldestArray.length > 0) {
          const oldestTimestamp = oldestArray[0].score;
          retryAfterMs = Math.max(0, oldestTimestamp + windowMs - now);
        }

        return {
          allowed: false,
          currentCount,
          limit,
          windowMs,
          retryAfterMs,
        };
      }
    } catch (error) {
      console.error(`RateLimiter error for key ${key}:`, error);
      // Fail-open on Redis errors to prevent locking out services completely
      return {
        allowed: true,
        currentCount: 0,
        limit,
        windowMs,
        retryAfterMs: 0,
      };
    }
  }

  /**
   * Resets the rate limiter for a specific key.
   */
  public async reset(limitKey: string): Promise<void> {
    const client = this.redisService.getClient();
    const key = `${this.keyPrefix}${limitKey}`;
    try {
      await client.del(key);
    } catch (error) {
      console.error(`RateLimiter error resetting key ${key}:`, error);
    }
  }
}
