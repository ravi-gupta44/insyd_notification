
# Insyd Notification System — POC Design (Bootstrapped 100 DAUs → Ready to Scale)
---

## 1. Goals & Non‑Goals
**Goals**
- Notify users in near‑real‑time for activities relevant to them: new blog posts, comments, likes, new followers, job interactions, mentions.
- Keep the POC minimal: no auth, no fancy UI, no external queues required.
- Ship a clean seam for future scaling (workers, queues, richer fanout, personalization).

**Non‑Goals (POC)**
- Production‑grade auth/ACL, multi‑region replication, enterprise observability.
- Complex deduping, batching, notification preference center (keep hooks for later).

---

## 2. Key Concepts
- **Producer Events**: Domain actions (e.g., *user A posts blog B*) turned into lightweight events.
- **Outbox**: Durable table that records events (append-only) ensuring *at-least-once* processing.
- **Fanout**: Convert an event into *N* per-recipient **Notification** rows (aka inbox model).
- **Delivery**: Pull (REST) + Push (SSE stream) channels to the client.
- **State**: SQLite for POC (swap to Postgres/MySQL later with identical schema).

---

## 3. High-Level Architecture

```
[Frontend App]  <--SSE (push) / REST (pull)-->  [Notification Service API]
                                                      |
                                                      | (Tx) write Event → Outbox
                                                      v
                                               [Fanout Worker (inline POC)]
                                                      |
                                                      v
                                            [Notifications (per recipient)]
                                                      |
                                    REST (list/mark-read)  |  SSE (live-push)
```

POC runs **as a single Node process**:
- Express API
- In-process fanout “worker”
- SQLite DB via `better-sqlite3`
- SSE endpoint for live updates

---

## 4. Data Model (POC)

**users**
- `id` (PK), `name`

**follows**
- `follower_id`, `followee_id` (composite PK)

**events** (outbox)
- `id` (PK), `type` (e.g., POST_PUBLISHED, LIKE_ADDED, FOLLOWED),
- `actor_id`, `entity_type`, `entity_id`, `target_user_id` (optional), `created_at`, `payload` (JSON)

**notifications**
- `id` (PK), `user_id` (recipient), `event_id` (FK), `title`, `body`, `seen` (0/1), `created_at`

Notes:
- POC creates notifications synchronously after an event write (inline fanout). For scale, move fanout to async worker(s).

---

## 5. Core Flows

### 5.1 Follow
1. `POST /follow` (follower_id, followee_id)
2. Create event `FOLLOWED` with `actor_id = follower`, `target_user_id = followee`
3. Fanout: notify `followee`

### 5.2 Publish Post
1. `POST /event` with `type=POST_PUBLISHED`, `actor_id`, `entity_id`
2. Fanout to all followers of `actor_id`

### 5.3 Like / Comment / Mention
- Same as publish; choose appropriate `type` and resolve recipients (author, commenters, mentions, etc.).

### 5.4 Delivery
- **Pull**: `GET /notifications?userId=...`
- **Push**: `GET /stream?userId=...` (SSE stream; auto-reconnect on client)

---

## 6. APIs (POC)
- `POST /follow` → follow graph edge
- `POST /unfollow`
- `POST /event` → record event + inline fanout
- `GET /notifications?userId=&limit=&offset=` → list newest first
- `POST /notifications/:id/seen` → mark read
- `GET /stream?userId=` → SSE push of new notifications

---

## 7. Scaling Path (100 DAUs → 1M DAUs)

**a) Storage & Indexing**
- Move SQLite → Postgres or MySQL. Partition `notifications(user_id, created_at)`.
- Add composite indexes: `(user_id, created_at desc)`, `(event_id)`.

**b) Eventing**
- Replace inline fanout with **queue** (e.g., Kafka/RabbitMQ/SQS).  
- Multiple **Fanout Workers** consume outbox → write per-recipient notifications (idempotent by `(user_id,event_id)` unique key).

**c) Delivery**
- SSE is fine up to tens of thousands of long-lived connections per instance; beyond that use:
  - Sticky load balancing
  - Dedicated **Gateway** for WebSockets or SSE (e.g., NGINX, Envoy, or cloud push services)
  - Optional fan-in per user (merge multiple producers)

**d) Batching & Throttling**
- Per-user rate limits and rollups (e.g., “+12 new likes on your post”). Cron/streaming job for aggregation windows.

**e) Preferences & Mute**
- Add `notification_preferences` table (type → channel → frequency) + `muted_users`

**f) Reliability**
- Outbox pattern with transactional write (in-app POC ensures write before fanout). For scale, use DB transaction + message enqueue (or CDC).

**g) Observability**
- Counters: events/sec, fanout latency, delivery latency (p50/p95), SSE connection count.
- Logs with event ids, user ids (hashed), and fanned recipient counts.

**h) Cost Controls**
- Start single small DB + 1–2 app instances.
- Store notification bodies as templates + parameters to reduce write amplification.
- TTL/archival policy on old notifications.

---

## 8. Performance Estimates (Rules of Thumb)
- Fanout per event bounded by avg followers per user. At 1M DAUs, worst spikes occur for celebrity accounts → use:
  - **Write-time fanout** for normal users
  - **Read-time (pull) fanout** or delayed batch for “celeb” users (dynamic threshold).
- SSE payloads are tiny JSON lines; with gzip+http/2, tens of KB/user/day is typical.

---

## 9. Limitations (POC)
- No auth → anyone can act as “any user” (OK for demo only).
- In-process fanout → single point of failure.
- No retry/backoff beyond client SSE reconnect.
- No preferences/muting; minimal schema.

---

## 10. Security & Privacy (Future)
- Proper auth (JWT), per-route RBAC.
- Row-level scoping, privacy on follows/blocks.
- PII minimization and encryption at rest in production DB.

---

## 11. Local Dev & Demo
- Start backend, then frontend.
- Choose a “current user” in the UI. Open two browser windows as different users to see live notifications via SSE.

