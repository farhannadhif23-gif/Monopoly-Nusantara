import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';
import { registerSocketHandlers } from './socketHandlers.js';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();
app.use(cors());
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

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

registerSocketHandlers(io, manager);

// Authoritative server tick every 500ms for turn timers, auction clocks, reconnect expiry & AI turns
setInterval(() => {
  const updates = manager.tickTimers(Date.now());
  for (const u of updates) {
    if (u.events.length > 0) io.to(u.code).emit('game:events', u.events);
    if (u.roomState.gameState) io.to(u.code).emit('game:state', u.roomState.gameState);
    io.to(u.code).emit('room:updated', u.roomState);
  }
}, 500);

server.listen(PORT, () => {
  console.log(`🎲 Monopoli Nusantara Server running on http://localhost:${PORT}`);
});
