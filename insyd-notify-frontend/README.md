
# Insyd Notify Frontend (POC)

**Stack:** React + Vite + Axios + SSE

## Quickstart

```bash
cd insyd-notify-frontend
npm install
npm run dev
# open http://localhost:5173
# (Backend must be running at http://localhost:4000 or set VITE_API_BASE)
```

To point to a deployed backend:

```bash
# .env
VITE_API_BASE=https://your-backend.example.com
```

## Deploy (Netlify/Vercel)
- Build: `npm run build`
- Publish directory: `dist/`
- Set env `VITE_API_BASE` to your backend URL.
