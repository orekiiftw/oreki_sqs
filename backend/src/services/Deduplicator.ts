import { RedisService } from './RedisService';

export class Deduplicator {
  private redisService: RedisService;
  private keyPrefix = 'dedup:';

  constructor() {
    this.redisService = RedisService.getInstance();
  }

  /**
   * Checks if a deduplication key is already present in Redis.
   * If not, sets the key with a TTL (Time-To-Live) and returns false (not a duplicate).
   * If it is present, returns true (it is a duplicate).
   * 
   * @param deduplicationId The unique message deduplication identifier.
   * @param ttlSeconds The window (in seconds) during which duplicates are blocked.
   */
  public async isDuplicate(deduplicationId: string, ttlSeconds: number = 60): Promise<boolean> {
    const client = this.redisService.getClient();
    const key = `${this.keyPrefix}${deduplicationId}`;

    try {
      // SET key value EX ttl NX
      // NX: Only set the key if it does not already exist.
      // EX: Set the specified expire time, in seconds.
      const result = await client.set(key, '1', {
        EX: ttlSeconds,
        NX: true
      });

      // If result is 'OK', the key was set (not a duplicate)
      // If result is null, the key already existed (duplicate)
      return result === null;
    } catch (error) {
      console.error(`Deduplicator error checking key ${key}:`, error);
      // In case of Redis failure, default to false (allow processing) to prevent blocking
      return false;
    }
  }

  /**
   * Manually removes a deduplication key, allowing the message to be processed again.
   */
  public async clearDeduplication(deduplicationId: string): Promise<void> {
    const client = this.redisService.getClient();
    const key = `${this.keyPrefix}${deduplicationId}`;
    try {
      await client.del(key);
    } catch (error) {
      console.error(`Deduplicator error clearing key ${key}:`, error);
    }
  }
}
