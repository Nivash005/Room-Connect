# ConnectRoom — Deployment, Media Capacity & Operations Guide

## 1. Architecture Summary
- **Frontend (`apps/web`)**: React 18 + Vite + Tailwind CSS + Socket.IO Client + LiveKit React Components, deployable to **Vercel** or Nginx Docker.
- **Backend (`apps/server`)**: Node.js + Express + TypeScript + Socket.IO (with Redis pub/sub adapter) + BullMQ cleanup worker, deployable to **Render** or any Docker VPS.
- **Database**: Managed **PostgreSQL 16** with `ON DELETE CASCADE` and transactional room closure.
- **Cache & Ephemeral State**: Managed **Redis 7** for presence, typing indicators, Socket.IO pub/sub, BullMQ queues, and JWT revocation lists.
- **Media SFU**: **LiveKit Cloud** (recommended) or self-hosted LiveKit SFU (`infrastructure/livekit/livekit.yaml`).
- **Object Storage**: S3-compatible storage (AWS S3, Cloudflare R2, or MinIO) with signed PUT/GET URLs and object lifecycle expiration.

## 2. LiveKit Cloud Capacity & Media Scaling
ConnectRoom uses LiveKit's SFU architecture with:
- **Simulcast** (`h180`, `h360`, `h720`) so subscribers only receive the resolution their tile size requires.
- **Adaptive Stream & Dynacast** so offscreen or paused video layers are automatically unsubscribed.
- **Server-enforced permissions**: Only `HOST` or participants with `canPublishMedia` receive `canPublish: true` grants.

### Recommended LiveKit Cloud Plan for 50+ Simultaneous Media Participants
- **LiveKit Cloud Scale / Ship** plan (supports 100+ concurrent room participants and 50+ simultaneous publishers with global edge routing and managed TURN/STUN).
- Note: Capacity is bounded by your LiveKit Cloud plan quotas and client bandwidth; do not claim unlimited capacity.

## 3. Required External Credentials
Before deploying to production, configure these values in your `.env` / hosting secrets:
1. `DATABASE_URL`: PostgreSQL connection string.
2. `REDIS_URL`: Redis connection string.
3. `JWT_SECRET`, `HOST_CREDENTIAL_SECRET`, `SESSION_SECRET`: 32+ byte random hex strings (`openssl rand -hex 32`).
4. `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`: From LiveKit Cloud dashboard.
5. `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`: From AWS S3, Cloudflare R2, or MinIO.

## 4. Production Build & Migration Commands
```bash
# 1. Install dependencies
npm install

# 2. Run database migrations
npm run db:migrate

# 3. Build all workspaces
npm run build

# 4. Start backend
npm run start --workspace=@connectroom/server
```
