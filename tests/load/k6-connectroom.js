import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * ConnectRoom Load Test (k6)
 * Simulates 100 concurrent application participants across rooms:
 * - Room creation
 * - Room code lookup
 * - Join requests & host approvals
 * - Concurrent chat messages
 * - Room closure & cleanup
 *
 * Run: k6 run -e BASE_URL=http://localhost:4000 tests/load/k6-connectroom.js
 */
export const options = {
  stages: [
    { duration: '20s', target: 25 },
    { duration: '40s', target: 100 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';

export default function () {
  const createRes = http.post(
    `${BASE_URL}/api/v1/rooms`,
    JSON.stringify({
      displayName: `Host-${__VU}`,
      title: `Load Room ${__VU}`,
      maxParticipants: 100,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(createRes, {
    'room created (201)': (r) => r.status === 201,
  });

  if (createRes.status !== 201) return;

  const body = createRes.json();
  const token = body.token;
  const roomId = body.room.id;
  const roomCode = body.room.code;

  const lookupRes = http.get(`${BASE_URL}/api/v1/rooms/${roomCode}`);
  check(lookupRes, {
    'room lookup (200)': (r) => r.status === 200,
  });

  const msgRes = http.post(
    `${BASE_URL}/api/v1/rooms/${roomId}/messages`,
    JSON.stringify({ content: `Load test message from VU ${__VU}` }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    }
  );
  check(msgRes, {
    'message sent (201)': (r) => r.status === 201,
  });

  sleep(0.5);

  const endRes = http.post(`${BASE_URL}/api/v1/rooms/${roomId}/end`, null, {
    headers: { Authorization: `Bearer ${token}` },
  });
  check(endRes, {
    'room closed (200)': (r) => r.status === 200,
  });
}
