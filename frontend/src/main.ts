// API Configuration
const API_HOST = window.location.hostname;
const API_PORT = '3001';
const API_BASE = `http://${API_HOST}:${API_PORT}/api`;

// State
let activeTab: 'active' | 'dlq' = 'active';
let workerRunning = false;
let isConnected = false;

// DOM Elements
const elBackendStatus = document.getElementById('backend-status')!;
const elBackendState = document.getElementById('backend-state')!;
const elWorkerStatus = document.getElementById('worker-status')!;
const elWorkerState = document.getElementById('worker-state')!;
const elBtnToggleWorker = document.getElementById('btn-toggle-worker') as HTMLButtonElement;

const elStatVisible = document.getElementById('stat-visible')!;
const elStatInvisible = document.getElementById('stat-invisible')!;
const elStatDlq = document.getElementById('stat-dlq')!;

const elCountActiveTab = document.getElementById('count-active-tab')!;
const elCountDlqTab = document.getElementById('count-dlq-tab')!;

const elTabActive = document.getElementById('tab-active') as HTMLButtonElement;
const elTabDlq = document.getElementById('tab-dlq') as HTMLButtonElement;
const elMessagesList = document.getElementById('messages-list')!;

// Producer Elements
const elTaskText = document.getElementById('task-text') as HTMLInputElement;
const elTaskProcessTime = document.getElementById('task-process-time') as HTMLInputElement;
const elTaskFailRate = document.getElementById('task-fail-rate') as HTMLInputElement;
const elTaskDedupId = document.getElementById('task-dedup-id') as HTMLInputElement;
const elBtnGenDedup = document.getElementById('btn-gen-dedup') as HTMLButtonElement;
const elBtnPushTask = document.getElementById('btn-push-task') as HTMLButtonElement;
const elBtnPushRandom = document.getElementById('btn-push-random') as HTMLButtonElement;
const elBtnPushRandomBulk = document.getElementById('btn-push-random-bulk') as HTMLButtonElement;

// Settings Form Elements
const elSettingsForm = document.getElementById('settings-form') as HTMLFormElement;
const elCfgBaseDelay = document.getElementById('cfg-base-delay') as HTMLInputElement;
const elCfgMaxDelay = document.getElementById('cfg-max-delay') as HTMLInputElement;
const elCfgVisibility = document.getElementById('cfg-visibility') as HTMLInputElement;
const elCfgMaxReceive = document.getElementById('cfg-max-receive') as HTMLInputElement;
const elCfgRateCount = document.getElementById('cfg-rate-count') as HTMLInputElement;
const elCfgRateWindow = document.getElementById('cfg-rate-window') as HTMLInputElement;
const elCfgDedupTtl = document.getElementById('cfg-dedup-ttl') as HTMLInputElement;

// Queue Actions
const elBtnPurgeQueue = document.getElementById('btn-purge-queue') as HTMLButtonElement;
const elBtnPurgeDlq = document.getElementById('btn-purge-dlq') as HTMLButtonElement;

// Logs Elements
const elLogsTerminal = document.getElementById('logs-terminal')!;
const elBtnClearLogs = document.getElementById('btn-clear-logs') as HTMLButtonElement;

// Simulated Task Templates
const TASK_TEMPLATES = [
  { text: 'Send Welcome Email', processTime: 800, failProbability: 0.1 },
  { text: 'Process Credit Card Payment', processTime: 2000, failProbability: 0.2 },
  { text: 'Resize Avatar Image', processTime: 600, failProbability: 0.0 },
  { text: 'Sync Lead to Salesforce CRM', processTime: 1500, failProbability: 0.3 },
  { text: 'Generate PDF Invoice', processTime: 1200, failProbability: 0.0 },
  { text: 'Verify User Phone Number', processTime: 700, failProbability: 0.1 },
  { text: 'Scan Attachment for Viruses', processTime: 3000, failProbability: 0.4 },
  { text: 'Upload Invoice to S3 Storage', processTime: 1000, failProbability: 0.0 }
];

// Initialize SSE Stream for Real-time Logs
function initLogStream() {
  const streamUrl = `${API_BASE}/logs/stream`;
  appendLog('system', 'System', 'Establishing connection to log stream...');
  
  const eventSource = new EventSource(streamUrl);

  eventSource.onopen = () => {
    setBackendConnected(true);
    appendLog('system', 'System', 'SSE log stream connected.');
  };

  eventSource.onmessage = (event) => {
    try {
      const logEntry = JSON.parse(event.data);
      appendLog(logEntry.level, logEntry.service, logEntry.message, logEntry.details);
    } catch (e) {
      // Heartbeats or malformed packets
    }
  };

  eventSource.onerror = () => {
    setBackendConnected(false);
    appendLog('error', 'System', 'Log stream disconnected. Retrying connection...');
    eventSource.close();
    setTimeout(initLogStream, 3000);
  };
}

function setBackendConnected(connected: boolean) {
  isConnected = connected;
  const statusDot = elBackendStatus.querySelector('.status-dot')!;
  
  if (connected) {
    statusDot.className = 'status-dot green';
    elBackendState.textContent = 'Connected';
    elBackendStatus.style.borderColor = 'rgba(16, 185, 129, 0.2)';
  } else {
    statusDot.className = 'status-dot red';
    elBackendState.textContent = 'Disconnected';
    elBackendStatus.style.borderColor = 'rgba(239, 68, 68, 0.2)';
    
    // Also mark worker as stopped if backend is down
    setWorkerStatus(false);
  }
}

function setWorkerStatus(running: boolean) {
  workerRunning = running;
  const statusDot = elWorkerStatus.querySelector('.status-dot')!;
  
  if (running) {
    statusDot.className = 'status-dot green';
    elWorkerState.textContent = 'Running';
    elWorkerStatus.style.borderColor = 'rgba(16, 185, 129, 0.2)';
    
    elBtnToggleWorker.textContent = 'Stop Worker';
    elBtnToggleWorker.className = 'btn-toggle red';
  } else {
    statusDot.className = 'status-dot red';
    elWorkerState.textContent = 'Stopped';
    elWorkerStatus.style.borderColor = 'rgba(239, 68, 68, 0.2)';
    
    elBtnToggleWorker.textContent = 'Start Worker';
    elBtnToggleWorker.className = 'btn-toggle green';
  }
}

// Helper to write formatted log line to dashboard terminal
function appendLog(level: string, service: string, message: string, details?: any) {
  const line = document.createElement('div');
  line.className = `log-line ${level}`;
  
  const timestamp = new Date().toLocaleTimeString();
  let detailsText = '';
  
  if (details && Object.keys(details).length > 0) {
    detailsText = ` | Details: ${JSON.stringify(details)}`;
  }
  
  line.textContent = `[${timestamp}] [${service}] ${message}${detailsText}`;
  elLogsTerminal.appendChild(line);
  
  // Auto-scroll
  elLogsTerminal.scrollTop = elLogsTerminal.scrollHeight;
  
  // Prune history in DOM to 100 entries max to prevent lag
  while (elLogsTerminal.childElementCount > 150) {
    elLogsTerminal.removeChild(elLogsTerminal.firstChild!);
  }
}

// Generate unique deduplication key
function generateDedupKey() {
  const key = `tx_${Math.random().toString(36).substring(2, 9)}_${Date.now().toString().slice(-4)}`;
  elTaskDedupId.value = key;
}

// API Interactions
async function fetchStats() {
  if (!isConnected) return;
  try {
    const res = await fetch(`${API_BASE}/queue/stats`);
    if (!res.ok) throw new Error();
    const stats = await res.json();
    
    elStatVisible.textContent = stats.visibleCount;
    elStatInvisible.textContent = stats.invisibleCount;
    elStatDlq.textContent = stats.dlqCount;
    
    elCountActiveTab.textContent = stats.activeCount;
    elCountDlqTab.textContent = stats.dlqCount;
  } catch (err) {
    // Fail silently in loops
  }
}

async function fetchMessages() {
  if (!isConnected) return;
  try {
    const endpoint = activeTab === 'active' ? 'messages' : 'dlq';
    const res = await fetch(`${API_BASE}/queue/${endpoint}`);
    if (!res.ok) throw new Error();
    const messages = await res.json();
    
    renderMessages(messages);
  } catch (err) {
    // Fail silently in loops
  }
}

function renderMessages(messages: any[]) {
  elMessagesList.innerHTML = '';
  
  if (messages.length === 0) {
    elMessagesList.innerHTML = `<div class="empty-state">No messages in ${activeTab === 'active' ? 'active queue' : 'Dead Letter Queue'}.</div>`;
    return;
  }

  const now = Date.now();

  messages.forEach((msg) => {
    const item = document.createElement('div');
    item.className = 'message-item';
    
    const isInvisible = msg.visibleAt > now;
    const visibilityText = isInvisible ? 'Invisible' : 'Visible';
    const statusClass = activeTab === 'dlq' ? 'dlq' : (isInvisible ? 'invisible' : 'visible');
    
    // Calculate visibility countdown
    let countdownHtml = '';
    if (activeTab === 'active') {
      if (isInvisible) {
        const secondsLeft = ((msg.visibleAt - now) / 1000).toFixed(1);
        countdownHtml = `<span class="countdown-timer invisible">Locks: ${secondsLeft}s</span>`;
      } else {
        countdownHtml = `<span class="countdown-timer visible">Ready</span>`;
      }
    }

    const dedupTagHtml = msg.payload.deduplicationId 
      ? `<span class="msg-tag" title="Deduplication Key">Dedup: ${msg.payload.deduplicationId}</span>` 
      : '';

    item.innerHTML = `
      <div class="msg-main">
        <div class="msg-meta">
          <span class="msg-status-dot ${statusClass}"></span>
          <span class="msg-id">${msg.id}</span>
          <span class="msg-payload-text">${escapeHtml(msg.payload.text || 'Empty Payload')}</span>
          ${dedupTagHtml}
        </div>
        <div class="msg-details-row">
          <span>Processing time: <strong>${msg.payload.processingTimeMs || 500}ms</strong></span>
          <span>Fail rate: <strong>${((msg.payload.failProbability || 0) * 100).toFixed(0)}%</strong></span>
          <span>Attempts: <strong>${msg.deliveryCount}</strong></span>
          <span>Age: <strong>${Math.round((now - msg.createdAt) / 1000)}s</strong></span>
        </div>
      </div>
      <div class="msg-time-badge">
        ${countdownHtml}
        <span class="time-val">${new Date(msg.createdAt).toLocaleTimeString()}</span>
      </div>
    `;
    
    elMessagesList.appendChild(item);
  });
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Fetch worker configurations
async function fetchWorkerConfig() {
  if (!isConnected) return;
  try {
    const res = await fetch(`${API_BASE}/worker/config`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    
    const config = data.config;
    elCfgBaseDelay.value = config.basePollDelayMs;
    elCfgMaxDelay.value = config.maxPollDelayMs;
    elCfgVisibility.value = config.visibilityTimeoutMs;
    elCfgMaxReceive.value = config.maxReceiveCount;
    elCfgRateCount.value = config.rateLimitCount;
    elCfgRateWindow.value = config.rateLimitWindowMs;
    elCfgDedupTtl.value = config.deduplicationTtlSec;
    
    setWorkerStatus(data.isRunning);
  } catch (err) {
    appendLog('error', 'UI', 'Failed to retrieve worker configurations.');
  }
}

// Publish single message
async function pushMessage(payload: any) {
  try {
    const res = await fetch(`${API_BASE}/queue/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    });

    if (res.status === 409) {
      const errData = await res.json();
      appendLog('warn', 'UI', `Deduplicated: ${errData.error}`);
      return false;
    }

    if (!res.ok) throw new Error('API Error');
    fetchStats();
    fetchMessages();
    return true;
  } catch (err) {
    appendLog('error', 'UI', 'Failed to send message to queue.');
    return false;
  }
}

// Event Listeners

// Generate deduplication key click
elBtnGenDedup.addEventListener('click', generateDedupKey);

// Push custom task
elBtnPushTask.addEventListener('click', () => {
  const text = elTaskText.value.trim() || 'Custom Manual Task';
  const processingTimeMs = parseInt(elTaskProcessTime.value) || 1000;
  const failProbability = parseFloat(elTaskFailRate.value) || 0;
  const deduplicationId = elTaskDedupId.value.trim() || undefined;

  pushMessage({
    text,
    processingTimeMs,
    failProbability,
    deduplicationId,
  });

  elTaskText.value = '';
  elTaskDedupId.value = '';
});

// Push single random task
elBtnPushRandom.addEventListener('click', () => {
  const template = TASK_TEMPLATES[Math.floor(Math.random() * TASK_TEMPLATES.length)];
  const isDuplicate = Math.random() < 0.25; // 25% chance of duplicating the last dedup key
  
  let dedupKey = undefined;
  if (Math.random() < 0.7) { // 70% chance of using a dedup key
    if (isDuplicate && elTaskDedupId.dataset.lastKey) {
      dedupKey = elTaskDedupId.dataset.lastKey;
      appendLog('system', 'UI', `Simulating Duplicate Action: Sending same key "${dedupKey}"`);
    } else {
      dedupKey = `tx_${Math.random().toString(36).substring(2, 9)}`;
      elTaskDedupId.dataset.lastKey = dedupKey;
    }
  }

  pushMessage({
    text: template.text,
    processingTimeMs: template.processTime,
    failProbability: template.failProbability,
    deduplicationId: dedupKey
  });
});

// Push bulk tasks (to test rate limits)
elBtnPushRandomBulk.addEventListener('click', async () => {
  appendLog('system', 'UI', 'Publishing 10 tasks concurrently to test rate-limiting / deduplication backpressure...');
  
  const promises = Array.from({ length: 10 }).map((_, i) => {
    const template = TASK_TEMPLATES[Math.floor(Math.random() * TASK_TEMPLATES.length)];
    // Add some duplicate keys in the bulk send to test de-duplication
    let dedupKey = undefined;
    if (i < 3) {
      dedupKey = 'bulk-dedup-tx-key';
    } else {
      dedupKey = `bulk-tx-${Math.random().toString(36).substring(2, 7)}`;
    }

    return pushMessage({
      text: `${template.text} (Bulk ${i + 1})`,
      processingTimeMs: template.processTime,
      // Make some bulk tasks fail to watch retries & DLQ
      failProbability: i === 5 ? 1.0 : template.failProbability, 
      deduplicationId: dedupKey
    });
  });

  await Promise.all(promises);
});

// Settings Form Submission
elSettingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const body = {
    basePollDelayMs: parseInt(elCfgBaseDelay.value),
    maxPollDelayMs: parseInt(elCfgMaxDelay.value),
    visibilityTimeoutMs: parseInt(elCfgVisibility.value),
    maxReceiveCount: parseInt(elCfgMaxReceive.value),
    rateLimitCount: parseInt(elCfgRateCount.value),
    rateLimitWindowMs: parseInt(elCfgRateWindow.value),
    deduplicationTtlSec: parseInt(elCfgDedupTtl.value),
  };

  try {
    const res = await fetch(`${API_BASE}/worker/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error();
    appendLog('system', 'UI', 'Configuration updated and applied to running services.');
  } catch (err) {
    appendLog('error', 'UI', 'Failed to update worker configurations.');
  }
});

// Toggle Worker Active state
elBtnToggleWorker.addEventListener('click', async () => {
  const endpoint = workerRunning ? 'stop' : 'start';
  try {
    const res = await fetch(`${API_BASE}/worker/${endpoint}`, { method: 'POST' });
    if (!res.ok) throw new Error();
    const data = await res.json();
    setWorkerStatus(data.isRunning);
  } catch (err) {
    appendLog('error', 'UI', `Failed to execute ${endpoint} on worker.`);
  }
});

// Tab Toggles
elTabActive.addEventListener('click', () => {
  activeTab = 'active';
  elTabActive.className = 'tab-btn active';
  elTabDlq.className = 'tab-btn';
  fetchMessages();
});

elTabDlq.addEventListener('click', () => {
  activeTab = 'dlq';
  elTabActive.className = 'tab-btn';
  elTabDlq.className = 'tab-btn active';
  fetchMessages();
});

// Purges
elBtnPurgeQueue.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to purge the Active Queue and DLQ?')) return;
  try {
    await fetch(`${API_BASE}/queue/purge`, { method: 'POST' });
    fetchStats();
    fetchMessages();
  } catch (err) {
    appendLog('error', 'UI', 'Purge active queue operation failed.');
  }
});

elBtnPurgeDlq.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to purge the Dead Letter Queue?')) return;
  try {
    await fetch(`${API_BASE}/queue/purge-dlq`, { method: 'POST' });
    fetchStats();
    fetchMessages();
  } catch (err) {
    appendLog('error', 'UI', 'Purge DLQ operation failed.');
  }
});

// Clear Logs Terminal in DOM
elBtnClearLogs.addEventListener('click', async () => {
  try {
    await fetch(`${API_BASE}/logs/clear`, { method: 'POST' });
    elLogsTerminal.innerHTML = '';
    appendLog('system', 'System', 'Terminal cleared.');
  } catch (err) {
    elLogsTerminal.innerHTML = '';
  }
});

// Loops and initialization
initLogStream();

// Initial configurations fetch
setTimeout(() => {
  if (isConnected) {
    fetchWorkerConfig();
  }
}, 500);

// Fast Polling loop (stats and message list)
setInterval(() => {
  fetchStats();
  fetchMessages();
}, 1000);
