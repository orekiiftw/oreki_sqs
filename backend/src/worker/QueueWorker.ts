import { ArrayQueue } from '../queue/ArrayQueue';
import { Deduplicator } from '../services/Deduplicator';
import { RateLimiter } from '../services/RateLimiter';
import { logger } from '../services/LogEmitter';

export interface WorkerConfig {
  basePollDelayMs: number;
  maxPollDelayMs: number;
  visibilityTimeoutMs: number;
  maxReceiveCount: number;
  rateLimitCount: number;
  rateLimitWindowMs: number;
  deduplicationTtlSec: number;
}

export class QueueWorker {
  private queue: ArrayQueue;
  private deduplicator: Deduplicator;
  private rateLimiter: RateLimiter;
  
  private isRunning = false;
  private basePollDelayMs = 1000;
  private maxPollDelayMs = 10000;
  private currentPollDelay = 1000;
  
  private visibilityTimeoutMs = 5000;
  private maxReceiveCount = 3;
  
  private rateLimitCount = 5;
  private rateLimitWindowMs = 5000;
  private deduplicationTtlSec = 30;

  constructor(queue: ArrayQueue) {
    this.queue = queue;
    this.deduplicator = new Deduplicator();
    this.rateLimiter = new RateLimiter();
  }

  public updateConfig(config: Partial<WorkerConfig>): void {
    if (config.basePollDelayMs !== undefined) this.basePollDelayMs = config.basePollDelayMs;
    if (config.maxPollDelayMs !== undefined) this.maxPollDelayMs = config.maxPollDelayMs;
    if (config.visibilityTimeoutMs !== undefined) this.visibilityTimeoutMs = config.visibilityTimeoutMs;
    if (config.maxReceiveCount !== undefined) this.maxReceiveCount = config.maxReceiveCount;
    if (config.rateLimitCount !== undefined) this.rateLimitCount = config.rateLimitCount;
    if (config.rateLimitWindowMs !== undefined) this.rateLimitWindowMs = config.rateLimitWindowMs;
    if (config.deduplicationTtlSec !== undefined) this.deduplicationTtlSec = config.deduplicationTtlSec;
    
    logger.log('info', 'Worker', 'Worker configuration updated.', this.getConfig());
  }

  public getConfig(): WorkerConfig {
    return {
      basePollDelayMs: this.basePollDelayMs,
      maxPollDelayMs: this.maxPollDelayMs,
      visibilityTimeoutMs: this.visibilityTimeoutMs,
      maxReceiveCount: this.maxReceiveCount,
      rateLimitCount: this.rateLimitCount,
      rateLimitWindowMs: this.rateLimitWindowMs,
      deduplicationTtlSec: this.deduplicationTtlSec,
    };
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.currentPollDelay = this.basePollDelayMs;
    logger.log('info', 'Worker', 'Queue Worker started.');
    this.run();
  }

  public stop(): void {
    this.isRunning = false;
    logger.log('info', 'Worker', 'Queue Worker stopped.');
  }

  public getStatus(): boolean {
    return this.isRunning;
  }

  /**
   * The core worker loop. Uses setTimeout recursively to prevent execution overlaps
   * and allow dynamic adjustment of delay intervals (backoff & rate limit throttling).
   */
  private async run(): Promise<void> {
    if (!this.isRunning) return;

    try {
      // 1. Rate Limiting Check
      const rateLimitResult = await this.rateLimiter.limit(
        'worker-pull',
        this.rateLimitCount,
        this.rateLimitWindowMs
      );

      if (!rateLimitResult.allowed) {
        logger.log(
          'warn', 
          'Worker', 
          `Rate limit hit (Max ${this.rateLimitCount} reqs / ${this.rateLimitWindowMs}ms). Throttling pull for ${Math.round(rateLimitResult.retryAfterMs)}ms.`,
          { currentCount: rateLimitResult.currentCount }
        );
        setTimeout(() => this.run(), rateLimitResult.retryAfterMs);
        return;
      }

      // 2. Poll message from Custom Queue
      const message = this.queue.poll(this.visibilityTimeoutMs, this.maxReceiveCount);

      // If no message, backoff exponentially
      if (!message) {
        this.currentPollDelay = Math.min(this.currentPollDelay * 1.5, this.maxPollDelayMs);
        logger.log('info', 'Worker', `Queue is empty. Backing off polling for ${Math.round(this.currentPollDelay)}ms.`);
        setTimeout(() => this.run(), this.currentPollDelay);
        return;
      }

      // Message pulled successfully! Reset poll delay back to base
      this.currentPollDelay = this.basePollDelayMs;
      logger.log('info', 'Worker', `Polled message "${message.id}" (Attempt ${message.deliveryCount}/${this.maxReceiveCount}).`, {
        messageId: message.id,
        deliveryCount: message.deliveryCount
      });


      // 4. Process Message (Simulated Work)
      const processingTime = message.payload.processingTimeMs || 500;
      logger.log('info', 'Worker', `Processing message "${message.id}"... simulated duration: ${processingTime}ms.`);

      setTimeout(() => {
        // Evaluate simulated failure
        const failProbability = message.payload.failProbability || 0;
        const simulateFailure = message.payload.simulateFailure === true || Math.random() < failProbability;

        if (simulateFailure) {
          logger.log(
            'error', 
            'Worker', 
            `Failed to process message "${message.id}". Released back to queue (Will become visible in ${this.visibilityTimeoutMs}ms).`,
            { messageId: message.id, deliveryCount: message.deliveryCount }
          );
          // Standard SQS-like visibility timeout handles retry. We do NOT acknowledge.
        } else {
          logger.log('info', 'Worker', `Successfully processed message "${message.id}". Acknowledging (removing).`);
          this.queue.acknowledge(message.id);
        }

        // Run next polling loop
        setTimeout(() => this.run(), this.currentPollDelay);
      }, processingTime);

    } catch (error) {
      logger.log('error', 'Worker', 'Worker encountered an unexpected error.', error);
      // Wait default delay and retry
      setTimeout(() => this.run(), this.basePollDelayMs);
    }
  }
}
