import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { ArrayQueue } from './queue/ArrayQueue';
import { RedisService } from './services/RedisService';
import { QueueWorker } from './worker/QueueWorker';
import { logger } from './services/LogEmitter';
import { Deduplicator } from './services/Deduplicator';

dotenv.config();

const app = express();
const port = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Initialize queue, services and worker
const queue = new ArrayQueue();
const deduplicator = new Deduplicator();
const worker = new QueueWorker(queue);

// Connect to Redis and start worker
const redisService = RedisService.getInstance();
redisService.connect().then(() => {
  logger.log('info', 'System', 'Redis connected successfully, starting background worker...');
  worker.start();
}).catch((err) => {
  logger.log('error', 'System', 'Failed to connect to Redis during startup.', err);
});

// REST API Endpoints

// 1. Enqueue Message
app.post('/api/queue/push', async (req, res) => {
  const { payload } = req.body;

  if (!payload) {
    res.status(400).json({ error: 'Payload is required.' });
    return;
  }

  const deduplicationId = payload.deduplicationId;

  // Perform push-time deduplication check if a key is provided
  if (deduplicationId) {
    const isDuplicate = await deduplicator.isDuplicate(deduplicationId, worker.getConfig().deduplicationTtlSec);
    if (isDuplicate) {
      logger.log('warn', 'Publisher', `Push rejected. Duplicate key "${deduplicationId}" detected.`, { deduplicationId });
      res.status(409).json({ error: `Message with deduplication key "${deduplicationId}" was recently enqueued.` });
      return;
    }
  }

  const msg = queue.push(payload);
  logger.log('info', 'Publisher', `Enqueued message "${msg.id}" successfully.`, { msg });
  res.status(201).json({ message: 'Enqueued successfully', data: msg });
});

// 2. Fetch Queue Stats
app.get('/api/queue/stats', (req, res) => {
  res.json(queue.getStats());
});

// 3. Retrieve Active Messages (for visualization)
app.get('/api/queue/messages', (req, res) => {
  res.json(queue.getActiveMessages());
});

// 4. Retrieve DLQ Messages
app.get('/api/queue/dlq', (req, res) => {
  res.json(queue.getDLQMessages());
});

// 5. Purge Queues
app.post('/api/queue/purge', (req, res) => {
  queue.purge();
  logger.log('info', 'System', 'Active queue and DLQ purged.');
  res.json({ message: 'Queue and DLQ purged successfully' });
});

// 6. Purge DLQ Only
app.post('/api/queue/purge-dlq', (req, res) => {
  queue.purgeDLQ();
  logger.log('info', 'System', 'DLQ purged.');
  res.json({ message: 'DLQ purged successfully' });
});

// 7. Get Worker config & status
app.get('/api/worker/config', (req, res) => {
  res.json({
    config: worker.getConfig(),
    isRunning: worker.getStatus()
  });
});

// 8. Update Worker config
app.post('/api/worker/config', (req, res) => {
  const newConfig = req.body;
  worker.updateConfig(newConfig);
  res.json({ message: 'Worker config updated successfully', config: worker.getConfig() });
});

// 9. Start Worker
app.post('/api/worker/start', (req, res) => {
  worker.start();
  res.json({ message: 'Worker started', isRunning: worker.getStatus() });
});

// 10. Stop Worker
app.post('/api/worker/stop', (req, res) => {
  worker.stop();
  res.json({ message: 'Worker stopped', isRunning: worker.getStatus() });
});

// 11. Fetch Log History
app.get('/api/logs/history', (req, res) => {
  res.json(logger.getHistory());
});

// 12. Clear Log History
app.post('/api/logs/clear', (req, res) => {
  logger.clearHistory();
  res.json({ message: 'Log history cleared' });
});

// 13. SSE Log Stream Endpoint
app.get('/api/logs/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  // Write immediate heartbeat comment to open connection
  res.write(': open connection\n\n');

  const onLog = (logEntry: any) => {
    res.write(`data: ${JSON.stringify(logEntry)}\n\n`);
  };

  logger.on('log', onLog);

  req.on('close', () => {
    logger.off('log', onLog);
  });
});

app.listen(port, () => {
  console.log(`Backend server listening at http://localhost:${port}`);
});
