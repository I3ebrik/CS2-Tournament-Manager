# Production Deploy Guide

## 1) Prepare environment

Create `.env` on the server (example):

```env
NODE_ENV=production
PORT=5000
DATABASE_URL=postgresql://USER:PASS@HOST:5432/DB_NAME

AUTO_BACKUP_INTERVAL_MINUTES=10
AUTO_BACKUP_KEEP=200
AUTO_BACKUP_DIR=backups

API_RATE_LIMIT=360
MUTATION_RATE_LIMIT=150
DUPLICATE_WINDOW_MS=1500
IDEMPOTENCY_TTL_MS=60000

LOG_API_BODY=0
LOG_API_REQUEST_START=0
```

## 2) Build and migrate

```bash
npm ci
npm run check
npm run build
npm run db:migrate
```

## 3) Run with PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

## 4) Configure reverse proxy

Use `deploy/nginx.conf.example` and update:
- `server_name`
- upstream host/port if needed

Then enable HTTPS (Let's Encrypt).

## 5) Smoke tests after deploy

1. Open `/api/health` and confirm `ok`.
2. Open the app on 2+ browsers and verify realtime updates.
3. Create/update match and verify data persists after server restart.
4. Create and restore a backup from admin panel.

## 6) Notes for ~18 concurrent users

- Current setup is suitable for this load in production mode.
- SSE + reduced polling should keep API pressure stable.
- Keep Postgres managed and monitor memory/CPU.

