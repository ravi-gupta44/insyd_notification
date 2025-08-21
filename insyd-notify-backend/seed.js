
import Database from "better-sqlite3";

const DB_PATH = process.env.DB_PATH || "./data.db";
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`DELETE FROM users; DELETE FROM follows; DELETE FROM events; DELETE FROM notifications;`);

const users = ["Ayaan", "Bhavya", "Charu", "Dev", "Esha"];
const insertUser = db.prepare("INSERT INTO users(id, name) VALUES (?, ?)");
users.forEach((name, idx) => insertUser.run(idx + 1, name));

// Pre-wire some follows
const follows = [
  [2,1], // Bhavya follows Ayaan
  [3,1], // Charu follows Ayaan
  [4,2], // Dev follows Bhavya
  [5,1], // Esha follows Ayaan
  [1,2], // Ayaan follows Bhavya
];
const insertFollow = db.prepare("INSERT OR IGNORE INTO follows(follower_id, followee_id) VALUES (?, ?)");
follows.forEach(([follower, followee]) => insertFollow.run(follower, followee));

console.log("Seeded users and follows.");
