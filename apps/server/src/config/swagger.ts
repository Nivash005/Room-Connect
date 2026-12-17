export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'ConnectRoom API',
    version: '1.0.0',
    description:
      'REST API for ConnectRoom — Private room-based real-time communication platform.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/rooms': {
      post: {
        summary: 'Create a private room',
        tags: ['Rooms'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['displayName'],
                properties: {
                  displayName: { type: 'string' },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  maxParticipants: { type: 'integer', default: 50 },
                  expiryMinutes: { type: 'integer' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'Room created with host session' } },
      },
    },
    '/rooms/{code}': {
      get: {
        summary: 'Lookup active room by code',
        tags: ['Rooms'],
        parameters: [
          { name: 'code', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Room summary' } },
      },
    },
    '/rooms/{id}/end': {
      post: {
        summary: 'End room and trigger complete cleanup (Host only)',
        tags: ['Rooms'],
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Room closing and cleanup queued' } },
      },
    },
    '/rooms/join-request': {
      post: {
        summary: 'Request to join a room',
        tags: ['Approvals'],
        responses: { '201': { description: 'Join request created' } },
      },
    },
    '/rooms/{id}/requests': {
      get: {
        summary: 'List pending join requests (Host only)',
        tags: ['Approvals'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Pending requests list' } },
      },
    },
    '/rooms/{id}/approve/{requestId}': {
      post: {
        summary: 'Approve join request (Host only)',
        tags: ['Approvals'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Participant approved' } },
      },
    },
    '/rooms/{id}/reject/{requestId}': {
      post: {
        summary: 'Reject join request (Host only)',
        tags: ['Approvals'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Request rejected' } },
      },
    },
    '/rooms/{id}/messages': {
      get: {
        summary: 'List room messages',
        tags: ['Messages'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Messages list' } },
      },
      post: {
        summary: 'Send a message',
        tags: ['Messages'],
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Message sent' } },
      },
    },
    '/files/upload-url': {
      post: {
        summary: 'Request signed S3 upload URL',
        tags: ['Files'],
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Signed upload URL' } },
      },
    },
    '/files/complete': {
      post: {
        summary: 'Verify uploaded file and publish to room',
        tags: ['Files'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'File verified and shared' } },
      },
    },
    '/files/{id}/download-url': {
      get: {
        summary: 'Get signed S3 download URL',
        tags: ['Files'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Signed download URL' } },
      },
    },
    '/rooms/{id}/livekit-token': {
      post: {
        summary: 'Generate room-scoped LiveKit access token',
        tags: ['LiveKit'],
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'LiveKit token and server URL' } },
      },
    },
  },
};
