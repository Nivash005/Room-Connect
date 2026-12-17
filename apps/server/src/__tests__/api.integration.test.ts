import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

// Ensure test env vars are set before importing app modules
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars-long';
process.env.HOST_CREDENTIAL_SECRET = 'test-host-secret-key-at-least-32-chars';
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-chars-long';
process.env.LIVEKIT_URL = 'wss://test.livekit.cloud';
process.env.LIVEKIT_API_KEY = 'devkey';
process.env.LIVEKIT_API_SECRET = 'secret-at-least-32-characters-long-123';

// In-memory state for mocked PostgreSQL & Redis in unit/integration CI
const revokedTokens = new Set<string>();
const revokedRooms = new Set<string>();

const mockRooms = new Map<
  string,
  {
    id: string;
    code: string;
    title: string;
    description: string | null;
    status: 'ACTIVE' | 'CLOSING' | 'CLOSED';
    max_participants: number;
    settings: Record<string, boolean>;
    created_at: Date;
    expires_at: Date | null;
  }
>();

const mockParticipants = new Map<
  string,
  {
    id: string;
    room_id: string;
    display_name: string;
    role: 'HOST' | 'PARTICIPANT';
    status: 'ACTIVE' | 'REMOVED' | 'BANNED' | 'LEFT';
    is_hand_raised: boolean;
    is_muted_by_host: boolean;
    can_publish_media: boolean;
    can_share_screen: boolean;
    joined_at: Date;
    last_seen_at: Date;
  }
>();

const mockJoinRequests = new Map<
  string,
  {
    id: string;
    room_id: string;
    display_name: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
    requested_at: Date;
    resolved_at: Date | null;
  }
>();

vi.mock('../services/redis', () => ({
  redis: {
    ping: vi.fn().mockResolvedValue('PONG'),
    connect: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn().mockResolvedValue(undefined),
  },
  createRedisClient: vi.fn(),
  getOnlineParticipantIds: vi.fn().mockResolvedValue([]),
  revokeToken: vi.fn(async (jti: string) => {
    revokedTokens.add(jti);
  }),
  revokeRoomTokens: vi.fn(async (roomId: string) => {
    revokedRooms.add(roomId);
  }),
  isTokenRevoked: vi.fn(
    async (jti: string, roomId: string) =>
      revokedTokens.has(jti) || revokedRooms.has(roomId)
  ),
  clearRoomRedisKeys: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../workers/cleanup.worker', () => ({
  enqueueRoomCleanup: vi.fn(async (roomId: string) => {
    mockRooms.delete(roomId);
  }),
  startCleanupWorker: vi.fn(),
  stopCleanupWorker: vi.fn(),
}));

vi.mock('../database/pool', () => {
  const execQuery = async (sql: string, params: unknown[] = []) => {
    const q = sql.trim();

    if (q === 'SELECT 1') return { rows: [{ '?column?': 1 }], rowCount: 1 };

    if (q.startsWith('INSERT INTO rooms')) {
      const id = '11111111-1111-4111-8111-111111111111';
      const room = {
        id,
        code: String(params[0]),
        title: String(params[2]),
        description: (params[3] as string | null) ?? null,
        status: 'ACTIVE' as const,
        max_participants: Number(params[4]),
        settings: JSON.parse(String(params[5])),
        created_at: new Date(),
        expires_at: params[6] as Date,
      };
      mockRooms.set(id, room);
      return { rows: [room], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO participants')) {
      const isHost = q.includes("'HOST'");
      const id = isHost
        ? '22222222-2222-4222-8222-222222222222'
        : '33333333-3333-4333-8333-333333333333';
      const p = {
        id,
        room_id: String(params[0]),
        display_name: String(params[1]),
        role: (isHost ? 'HOST' : 'PARTICIPANT') as 'HOST' | 'PARTICIPANT',
        status: 'ACTIVE' as const,
        is_hand_raised: false,
        is_muted_by_host: false,
        can_publish_media: true,
        can_share_screen: true,
        joined_at: new Date(),
        last_seen_at: new Date(),
      };
      mockParticipants.set(id, p);
      return { rows: [p], rowCount: 1 };
    }

    if (q.includes('FROM rooms r') && q.includes('WHERE r.code = $1')) {
      const code = String(params[0]);
      const room = Array.from(mockRooms.values()).find((r) => r.code === code);
      if (!room) return { rows: [], rowCount: 0 };
      const activeCount = Array.from(mockParticipants.values()).filter(
        (p) => p.room_id === room.id && p.status === 'ACTIVE'
      ).length;
      return { rows: [{ ...room, active_count: String(activeCount) }], rowCount: 1 };
    }

    if (q.includes('FROM rooms r') && q.includes('JOIN participants p')) {
      const room = mockRooms.get(String(params[0]));
      const p = mockParticipants.get(String(params[1]));
      if (!room || !p || p.room_id !== room.id) return { rows: [], rowCount: 0 };
      return {
        rows: [
          {
            room_status: room.status,
            expires_at: room.expires_at,
            participant_status: p.status,
            participant_role: p.role,
            display_name: p.display_name,
          },
        ],
        rowCount: 1,
      };
    }

    if (q.startsWith('SELECT * FROM rooms WHERE id = $1')) {
      const r = mockRooms.get(String(params[0]));
      return r ? { rows: [r], rowCount: 1 } : { rows: [], rowCount: 0 };
    }

    if (q.startsWith('INSERT INTO join_requests')) {
      const id = '44444444-4444-4444-8444-444444444444';
      const reqRow = {
        id,
        room_id: String(params[0]),
        display_name: String(params[1]),
        status: 'PENDING' as const,
        requested_at: new Date(),
        resolved_at: null,
      };
      mockJoinRequests.set(id, reqRow);
      return { rows: [reqRow], rowCount: 1 };
    }

    if (q.startsWith('UPDATE join_requests')) {
      const reqRow = mockJoinRequests.get(String(params[0]));
      if (!reqRow || reqRow.status !== 'PENDING') return { rows: [], rowCount: 0 };
      reqRow.status = q.includes("'APPROVED'") ? 'APPROVED' : 'REJECTED';
      reqRow.resolved_at = new Date();
      return { rows: [reqRow], rowCount: 1 };
    }

    if (q.includes('COUNT(*)::text AS count FROM participants')) {
      const roomId = String(params[0]);
      const count = Array.from(mockParticipants.values()).filter(
        (p) => p.room_id === roomId && p.status === 'ACTIVE'
      ).length;
      return { rows: [{ count: String(count) }], rowCount: 1 };
    }

    if (q.startsWith('SELECT can_publish_media, can_share_screen FROM participants')) {
      const p = mockParticipants.get(String(params[0]));
      return p
        ? {
            rows: [
              {
                can_publish_media: p.can_publish_media,
                can_share_screen: p.can_share_screen,
              },
            ],
            rowCount: 1,
          }
        : { rows: [], rowCount: 0 };
    }

    if (q.startsWith('UPDATE rooms') && q.includes("status = 'CLOSING'")) {
      const room = mockRooms.get(String(params[0]));
      if (!room || room.status !== 'ACTIVE') return { rows: [], rowCount: 0 };
      room.status = 'CLOSING';
      return { rows: [{ id: room.id }], rowCount: 1 };
    }

    if (q.startsWith('SELECT storage_key FROM files')) {
      return { rows: [], rowCount: 0 };
    }

    return { rows: [], rowCount: 0 };
  };

  return {
    pool: { query: execQuery, end: vi.fn() },
    query: execQuery,
    withTransaction: async (fn: (client: { query: typeof execQuery }) => Promise<unknown>) =>
      fn({ query: execQuery }),
  };
});

describe('ConnectRoom API End-to-End Flow', () => {
  let app: ReturnType<typeof import('../app').createApp>;
  let hostToken = '';
  let roomId = '';
  let roomCode = '';
  let requestId = '';

  beforeAll(async () => {
    const mod = await import('../app');
    app = mod.createApp();
  });

  it('GET /health returns 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('creates a room, looks it up, processes join request & host approval, issues LiveKit token, and closes room', async () => {
    // 1. Host creates room
    const createRes = await request(app)
      .post('/api/v1/rooms')
      .send({ displayName: 'Alice Host', title: 'Security Review' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.room.code).toMatch(/^CR-[A-Z2-9]{6}$/);
    hostToken = createRes.body.token;
    roomId = createRes.body.room.id;
    roomCode = createRes.body.room.code;

    // 2. Guest looks up room by code
    const lookupRes = await request(app).get(`/api/v1/rooms/${roomCode}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.room.title).toBe('Security Review');

    // 3. Guest requests to join
    const joinRes = await request(app)
      .post('/api/v1/rooms/join-request')
      .send({ code: roomCode, displayName: 'Bob Guest' });
    expect(joinRes.status).toBe(201);
    requestId = joinRes.body.requestId;

    // 4. Unauthorized user cannot approve
    const unauthApprove = await request(app)
      .post(`/api/v1/rooms/${roomId}/approve/${requestId}`)
      .set('Authorization', `Bearer ${joinRes.body.pendingToken}`);
    expect(unauthApprove.status).toBe(403);

    // 5. Host approves request
    const approveRes = await request(app)
      .post(`/api/v1/rooms/${roomId}/approve/${requestId}`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.approved).toBe(true);

    // 6. Host generates LiveKit token
    const lkRes = await request(app)
      .post(`/api/v1/rooms/${roomId}/livekit-token`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(lkRes.status).toBe(200);
    expect(typeof lkRes.body.token).toBe('string');

    // 7. Host ends room -> revokes tokens & cleans up
    const endRes = await request(app)
      .post(`/api/v1/rooms/${roomId}/end`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(endRes.status).toBe(200);

    // 8. Old token is now rejected
    const afterCloseRes = await request(app)
      .post(`/api/v1/rooms/${roomId}/livekit-token`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(afterCloseRes.status).toBe(401);
  });
});
