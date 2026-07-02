export interface QueueMessage {
  id: string;
  payload: any;
  visibleAt: number;        // Epoch timestamp (ms) when message becomes visible again
  deliveryCount: number;    // Number of times polled
  createdAt: number;        // Epoch timestamp (ms) when message was created
}

export class ArrayQueue {
  private activeQueue: QueueMessage[] = [];
  private dlq: QueueMessage[] = [];

  /**
   * Pushes a new message onto the queue.
   * By default, it is immediately visible.
   */
  public push(payload: any): QueueMessage {
    const message: QueueMessage = {
      id: Math.random().toString(36).substring(2, 11), // Simple readable unique ID
      payload,
      visibleAt: Date.now(),
      deliveryCount: 0,
      createdAt: Date.now(),
    };

    this.activeQueue.push(message);
    return message;
  }

  /**
   * Polls the next visible message from the queue.
   * If a message's delivery count exceeds maxReceiveCount, it is moved to the DLQ.
   */
  public poll(visibilityTimeoutMs: number, maxReceiveCount: number): QueueMessage | null {
    const now = Date.now();

    // Find the first message that is visible (visibleAt is in the past or present)
    const messageIndex = this.activeQueue.findIndex(msg => msg.visibleAt <= now);
    if (messageIndex === -1) {
      return null;
    }

    const message = this.activeQueue[messageIndex];
    message.deliveryCount += 1;

    // Check if the message has exceeded maximum retries
    if (message.deliveryCount > maxReceiveCount) {
      // Remove from active queue
      this.activeQueue.splice(messageIndex, 1);
      // Move to DLQ
      this.dlq.push(message);
      
      // Recurse to find the next valid visible message
      return this.poll(visibilityTimeoutMs, maxReceiveCount);
    }

    // Hide the message by extending its visibility timeout
    message.visibleAt = now + visibilityTimeoutMs;
    return message;
  }

  /**
   * Deletes a message from the queue, indicating successful processing (equivalent to SQS DeleteMessage).
   */
  public acknowledge(id: string): boolean {
    const index = this.activeQueue.findIndex(msg => msg.id === id);
    if (index !== -1) {
      this.activeQueue.splice(index, 1);
      return true;
    }
    return false;
  }

  /**
   * Changes the visibility timeout of a specific message.
   */
  public changeVisibility(id: string, visibilityTimeoutMs: number): boolean {
    const message = this.activeQueue.find(msg => msg.id === id);
    if (message) {
      message.visibleAt = Date.now() + visibilityTimeoutMs;
      return true;
    }
    return false;
  }

  /**
   * Returns statistics about the state of the queue.
   */
  public getStats() {
    const now = Date.now();
    let visibleCount = 0;
    let invisibleCount = 0;

    for (const msg of this.activeQueue) {
      if (msg.visibleAt <= now) {
        visibleCount++;
      } else {
        invisibleCount++;
      }
    }

    return {
      activeCount: this.activeQueue.length,
      visibleCount,
      invisibleCount,
      dlqCount: this.dlq.length,
    };
  }

  /**
   * Inspect current messages in active queue.
   */
  public getActiveMessages(): QueueMessage[] {
    return [...this.activeQueue];
  }

  /**
   * Inspect current messages in DLQ.
   */
  public getDLQMessages(): QueueMessage[] {
    return [...this.dlq];
  }

  /**
   * Purges all messages from the queue.
   */
  public purge(): void {
    this.activeQueue = [];
    this.dlq = [];
  }

  /**
   * Purges DLQ messages only.
   */
  public purgeDLQ(): void {
    this.dlq = [];
  }
}
