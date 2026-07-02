# 🚀 Pull-Based Queue Engine

![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)
![NodeJS](https://img.shields.io/badge/node.js-6DA55F?style=for-the-badge&logo=node.js&logoColor=white)
![Redis](https://img.shields.io/badge/redis-%23DD0031.svg?style=for-the-badge&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/docker-%230db7ed.svg?style=for-the-badge&logo=docker&logoColor=white)

A high-performance, in-memory pull-based queue system built from scratch in Node.js and TypeScript. This project serves as an educational and highly functional replacement for cloud queues like AWS SQS, demonstrating how to handle distributed system complexities manually.

---

## ✨ Features

- **🧠 In-Memory Array Queue**: Blazing fast push/pop operations running directly in RAM.
- **⏱️ Visibility Timeouts**: Messages are hidden when popped. If not explicitly acknowledged (`ack`), they reappear for other workers to retry.
- **💀 Dead Letter Queue (DLQ)**: Tasks that fail repeatedly are safely moved to a DLQ for inspection.
- **🛡️ Atomic Deduplication**: Prevents duplicate task execution using Redis `SET NX` locks with sliding windows.
- **🚦 Rate Limiting**: Ensures downstream safety by throttling processing speed using Redis Sorted Sets (`ZSET`) for millisecond-accurate sliding windows.
- **💤 Long Polling & Exponential Backoff**: Workers dynamically rest when the queue is empty to save CPU cycles.
- **📡 Server-Sent Events (SSE)**: Real-time, highly efficient logging streamed directly to the frontend dashboard.
- **🎨 Minimalist Dashboard**: A tasteful, elegant dark-mode UI built with Vanilla CSS and Vite.

---

## 🏗️ Architecture

```mermaid
graph TD
    A[Frontend Dashboard] -->|HTTP POST| B(Express API)
    A <-->|Server-Sent Events| B
    B -->|Push| C{Array Queue}
    D[Queue Worker] -->|Pop| C
    D <-->|Check Duplicates & Limits| E[(Redis)]
    D -->|Ack / Fail| C
    C -->|Max Retries Exceeded| F[Dead Letter Queue]
```

---

## 🚀 Getting Started

The entire stack is containerized using Docker. You can spin up the Frontend, Backend, and Redis instances with a single command.

### Prerequisites
- [Docker](https://www.docker.com/) and Docker Compose installed.

### Installation

1. Clone the repository and navigate to the project directory:
   ```bash
   cd pull_based_queue
   ```

2. Spin up the containers:
   ```bash
   docker compose up --build -d
   ```

3. Open the dashboard in your browser:
   **[http://localhost:3000](http://localhost:3000)**

---

## 📂 Project Structure

```text
pull_based_queue/
├── docker-compose.yml       # Container orchestration
├── frontend/                # Vite + TypeScript UI
│   ├── src/
│   │   ├── index.css        # Elegant minimalist styling
│   │   └── main.ts          # API interactions & SSE listener
│   └── Dockerfile
└── backend/                 # Node + Express + TS Backend
    ├── src/
    │   ├── queue/
    │   │   └── ArrayQueue.ts    # Core queue engine & DLQ
    │   ├── services/
    │   │   ├── RedisService.ts  # Central store connection
    │   │   ├── Deduplicator.ts  # Atomic Redis locks
    │   │   └── RateLimiter.ts   # ZSET Sliding window limit
    │   ├── worker/
    │   │   └── QueueWorker.ts   # Exponential backoff consumer
    │   └── index.ts             # REST API & SSE Emitter
    └── Dockerfile
```

---

## 🧠 Design Decisions & Trade-offs

* **Why an Array Queue instead of Redis Lists?** 
  To demonstrate how queue engines handle state natively. While an array is volatile (lost on restart), it allows us to manually implement and understand complex logic like Visibility Timeouts and DLQ routing without relying on a black-box implementation.
* **Why Redis for Rate Limiting?**
  Even though our queue is single-node, moving rate limiting and deduplication state to Redis allows us to safely horizontally scale our `QueueWorker` instances in the future without race conditions.

---
*Built with simplicity, clean code, and elegance in mind.*
