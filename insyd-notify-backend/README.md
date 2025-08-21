
# Insyd Notify Backend (POC)

**Stack:** Node.js (Express) + SQLite (better-sqlite3) + SSE

## Quickstart

```bash
cd insyd-notify-backend
npm install
npm run seed
npm run dev   # starts on :4000
```

## API

- `GET /users`
- `POST /follow` `{ follower_id, followee_id }`
- `POST /unfollow` `{ follower_id, followee_id }`
- `POST /event` `{ type, actor_id, entity_type?, entity_id?, target_user_id?, payload? }`
- `GET /notifications?userId=&limit=&offset=`
- `POST /notifications/:id/seen`
- `GET /stream?userId=` (SSE)

## Deploy (Render example)

- Add **Web Service** with Node build & start.
- Set `PORT` env to 4000 (or adjust start command).
- Persist DB by mounting a disk and using `DB_PATH=/data/data.db`.
