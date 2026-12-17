# ConnectRoom

**ConnectRoom** is a private, ephemeral, room-based real-time communication platform for web and Android.

A host creates a private room, receives a unique `CR-XXXXXX` code, approves or rejects incoming join requests in real time, and collaborates via LiveKit SFU video/audio calls, screen sharing, Socket.IO messaging, and S3-signed file sharing. When the host ends the room, all sessions are revoked and all room data (messages, files, participants, Redis keys, LiveKit room) is automatically deleted.

---

## Monorepo Structure

```text
connectroom/
  apps/
    web/              # React + Vite + Tailwind + LiveKit + Capacitor Android
    server/           # Node.js + Express + Socket.IO + PostgreSQL + Redis + BullMQ
  packages/
    shared-types/     # Shared TypeScript DTOs and Socket.IO event contracts
    validation/       # Shared Zod schemas and file magic-byte validators
  infrastructure/
    docker/           # Dockerfiles and Nginx reverse proxy
    livekit/          # LiveKit SFU reference configuration
    deployment/       # Render deployment manifest
  docs/               # Android APK & Production Deployment guides
  tests/load/         # k6 load testing suite
```

## Quick Start (Local Development)

1. **Copy environment template**:
   ```bash
   cp .env.example .env
   ```
   Fill in `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` from [LiveKit Cloud](https://cloud.livekit.io) for video/audio calling.

2. **Start PostgreSQL, Redis, and MinIO**:
   ```bash
   docker compose up -d postgres redis minio minio-init
   ```

3. **Install dependencies & run migrations**:
   ```bash
   npm install
   npm run db:migrate
   ```

4. **Start frontend and backend**:
   ```bash
   npm run dev
   ```
   - Web app: `http://localhost:5173`
   - API server: `http://localhost:4000`
   - OpenAPI Docs: `http://localhost:4000/api/docs`

## Testing

```bash
# Run server & web unit/integration tests
npm test

# Typecheck all packages
npm run typecheck

# Load test (requires k6 and running server)
k6 run -e BASE_URL=http://localhost:4000 tests/load/k6-connectroom.js
```

## Documentation
- [Android APK Build Guide](docs/ANDROID_APK_GUIDE.md)
- [Deployment & Infrastructure Guide](docs/DEPLOYMENT_AND_INFRASTRUCTURE.md)
