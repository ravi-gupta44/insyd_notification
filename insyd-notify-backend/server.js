
import express from "express";
import Database from "better-sqlite3";
import cors from "cors";
import morgan from "morgan";

const PORT = process.env.PORT || 4000;
const DB_PATH = process.env.DB_PATH || "./data.db";

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

// Create tables if not exist
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS follows(
  follower_id INTEGER NOT NULL,
  followee_id INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id)
);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  actor_id INTEGER NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  target_user_id INTEGER,
  payload TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notifications(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  event_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  seen INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_user_event ON notifications(user_id, event_id);
CREATE INDEX IF NOT EXISTS idx_notif_user_time ON notifications(user_id, created_at DESC);
`);

const app = express();
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// --- SSE clients registry ---
const sseClients = new Map(); // userId -> Set(res)

function sseSend(userId, data) {
  const set = sseClients.get(String(userId));
  if (!set) return;
  const line = `data: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(line);
}

app.get("/", (req, res) => {
  res.json({ ok: true, message: "Insyd Notify Backend" });
});

// --- Seed helper (user list) ---
app.get("/users", (req, res) => {
  const rows = db.prepare("SELECT * FROM users ORDER BY id").all();
  res.json(rows);
});

// --- Follow / Unfollow ---
app.post("/follow", (req, res) => {
  const { follower_id, followee_id } = req.body || {};
  if (!follower_id || !followee_id) return res.status(400).json({ error: "follower_id, followee_id required" });
  try {
    db.prepare("INSERT OR IGNORE INTO follows(follower_id, followee_id) VALUES (?, ?)").run(follower_id, followee_id);
    // Create an event and fanout
    const info = db.prepare(`
      INSERT INTO events(type, actor_id, entity_type, entity_id, target_user_id, payload)
      VALUES(?,?,?,?,?,?)
    `).run("FOLLOWED", follower_id, "user", String(followee_id), followee_id, JSON.stringify({}));
    fanoutEvent(info.lastInsertRowid);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/unfollow", (req, res) => {
  const { follower_id, followee_id } = req.body || {};
  if (!follower_id || !followee_id) return res.status(400).json({ error: "follower_id, followee_id required" });
  try {
    db.prepare("DELETE FROM follows WHERE follower_id=? AND followee_id=?").run(follower_id, followee_id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- Event Ingest (generic) ---
app.post("/event", (req, res) => {
  const { type, actor_id, entity_type, entity_id, target_user_id, payload } = req.body || {};
  if (!type || !actor_id) return res.status(400).json({ error: "type and actor_id required" });
  try {
    const info = db.prepare(`
      INSERT INTO events(type, actor_id, entity_type, entity_id, target_user_id, payload)
      VALUES(?,?,?,?,?,?)
    `).run(type, actor_id, entity_type || null, entity_id || null, target_user_id || null, JSON.stringify(payload || {}));
    fanoutEvent(info.lastInsertRowid);
    res.json({ ok: true, event_id: info.lastInsertRowid });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- Notifications ---
app.get("/notifications", (req, res) => {
  const userId = req.query.userId;
  const limit = Math.min(parseInt(req.query.limit || "50"), 200);
  const offset = Math.max(parseInt(req.query.offset || "0"), 0);
  if (!userId) return res.status(400).json({ error: "userId required" });
  const rows = db.prepare(`
    SELECT id, user_id, event_id, title, body, seen, created_at
    FROM notifications
    WHERE user_id=?
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(userId, limit, offset);
  res.json(rows);
});

app.post("/notifications/:id/seen", (req, res) => {
  const id = req.params.id;
  db.prepare("UPDATE notifications SET seen=1 WHERE id=?").run(id);
  res.json({ ok: true });
});

// --- SSE stream ---
app.get("/stream", (req, res) => {
  const userId = String(req.query.userId || "");
  if (!userId) return res.status(400).json({ error: "userId required" });

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  res.write(`event: hello\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  let set = sseClients.get(userId);
  if (!set) {
    set = new Set();
    sseClients.set(userId, set);
  }
  set.add(res);

  req.on("close", () => {
    set.delete(res);
    if (set.size === 0) sseClients.delete(userId);
  });
});

// --- Fanout logic (inline POC) ---
function fanoutEvent(eventId) {
  const ev = db.prepare("SELECT * FROM events WHERE id=?").get(eventId);
  if (!ev) return;

  let recipients = [];
  if (ev.type === "FOLLOWED" && ev.target_user_id) {
    recipients = [ev.target_user_id];
  } else {
    // default: notify followers of actor
    recipients = db.prepare("SELECT follower_id as id FROM follows WHERE followee_id=?").all(ev.actor_id).map(r => r.id);
  }

  const actor = db.prepare("SELECT name FROM users WHERE id=?").get(ev.actor_id);
  const actorName = actor ? actor.name : `User ${ev.actor_id}`;

  const titleBodyFor = (recipientId) => {
    switch (ev.type) {
      case "POST_PUBLISHED":
        return {
          title: "New post published",
          body: `${actorName} published a new post (${ev.entity_id}).`
        };
      case "LIKE_ADDED":
        return {
          title: "New like",
          body: `${actorName} liked ${ev.entity_type} ${ev.entity_id}.`
        };
      case "COMMENT_ADDED":
        return {
          title: "New comment",
          body: `${actorName} commented on ${ev.entity_type} ${ev.entity_id}.`
        };
      case "FOLLOWED":
        return {
          title: "New follower",
          body: `${actorName} started following you.`
        };
      default:
        return {
          title: ev.type,
          body: `${actorName} did ${ev.type}`
        };
    }
  };

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO notifications(user_id, event_id, title, body)
    VALUES (?,?,?,?)
  `);
  const insertMany = db.transaction((rows) => {
    for (const r of rows) {
      const { title, body } = titleBodyFor(r);
      insertStmt.run(r, ev.id, title, body);
    }
  });

  insertMany(recipients);

  // Push to SSE recipients
  for (const r of recipients) {
    const notif = db.prepare(`
      SELECT id, user_id, event_id, title, body, seen, created_at
      FROM notifications
      WHERE user_id=? AND event_id=?
    `).get(r, ev.id);
    if (notif) sseSend(r, { type: "notification", payload: notif });
  }
}

// --- Start ---
app.listen(PORT, () => {
  console.log(`Insyd Notify Backend listening on :${PORT}`);
});
