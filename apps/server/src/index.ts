import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

const manager = new RoomManager();

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'monopoli-nusantara-server',
    publicLobbies: manager.listPublicRooms().length,
    timestamp: Date.now(),
  });
});

app.get('/rooms/public', (_req, res) => {
  res.json({ rooms: manager.listPublicRooms() });
});

// Serve built 3D web frontend when present (enables 1-link single-service deployment on Render/Railway)
const webDistDir = path.resolve(__dirname, '../../mobile/dist');
const webIndexHtml = path.join(webDistDir, 'index.html');
if (fs.existsSync(webIndexHtml)) {
  app.use(
    express.static(webDistDir, {
      setHeaders(res, filePath) {
        if (filePath.endsWith('.glb')) {
          res.setHeader('Content-Type', 'model/gltf-binary');
          res.setHeader('Cache-Control', 'public, max-age=604800');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.endsWith('.mp3')) {
          res.setHeader('Cache-Control', 'public, max-age=604800');
        }
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/health') ||
      req.path.startsWith('/rooms') ||
      req.path.startsWith('/models/') ||
      req.path.startsWith('/assets/') ||
      req.path.startsWith('/audio/') ||
      /\.[a-zA-Z0-9]{2,5}$/.test(req.path)
    ) {
      next();
      return;
    }
    res.sendFile(webIndexHtml);
  });
}

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: CORS_ORIGIN, methods: ['GET', 'POST'] },
  // FR-07 / NFR: Fast heartbeat detection so silent network drops are detected within 3-5 seconds
  pingInterval: 2000,
  pingTimeout: 2500,
});

registerSocketHandlers(io, manager);

// Authoritative server tick every 500ms for turn timers, auction clocks, reconnect expiry & AI turns
const tickInterval = setInterval(() => {
  try {
    const updates = manager.tickTimers(Date.now());
    for (const u of updates) {
      if (u.closed) {
        io.to(u.code).emit('room:closed');
        continue;
      }
      if (u.roomState.gameState) {
        io.to(u.code).emit('game:update', {
          seq: u.seq,
          state: u.roomState.gameState,
          events: u.events,
          room: u.roomState,
        });
      } else {
        io.to(u.code).emit('room:updated', u.roomState);
      }
    }
  } catch (err) {
    console.error('[server tick] unhandled error:', err);
  }
}, 500);

function shutdown() {
  clearInterval(tickInterval);
  io.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, () => {
  console.log(`🎲 Monopoli Nusantara Server running on http://localhost:${PORT}`);
});
