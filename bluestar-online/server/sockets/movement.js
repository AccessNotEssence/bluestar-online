const entities = {};
const loungeHistory = [];

const HULL_BOUNDS = {
  minX: -84,
  maxX: 884,
  minY: 116,
  maxY: 644
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function resolveZone(x, y) {
  if (x < 90 && y > 200 && y < 525) return 'CRYO_BAY';
  if (x > 720 && y > 255 && y < 445) return 'AIRLOCK_A';
  if (y < 205) return 'BOW_VIEWPORT';
  if (Math.hypot(x - 400, y - 310) < 120) return 'LOGOS_HOLOTABLE';
  if (Math.hypot(x - 255, y - 295) < 85) return 'SECTOR_ALPHA';
  if (Math.hypot(x - 545, y - 325) < 85) return 'SECTOR_BETA';
  return 'CIC_WALKWAY';
}

function initSockets(server, residentAgentManager) {
  const { Server } = require('socket.io');
  const io = new Server(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  // Register Resident Agents & start lightweight spatial patrol loop
  if (residentAgentManager) {
    const agentEntities = residentAgentManager.getEntitiesMap();
    Object.values(agentEntities).forEach((ae) => {
      ae.zone = resolveZone(ae.x, ae.y);
    });
    Object.assign(entities, agentEntities);
    residentAgentManager.startSpatialLoop(io, entities);
  }

  io.on('connection', (socket) => {
    console.log(`[SOCKET CONNECTED] New client connected: ${socket.id}`);
    let lastMoveBroadcastAt = 0;

    socket.emit('currentEntities', entities);

    socket.on('joinLounge', (data = {}) => {
      const startX = clamp(typeof data.x === 'number' ? data.x : 400, HULL_BOUNDS.minX, HULL_BOUNDS.maxX);
      const startY = clamp(typeof data.y === 'number' ? data.y : 470, HULL_BOUNDS.minY, HULL_BOUNDS.maxY);

      entities[socket.id] = {
        id: socket.id,
        name: data.name || 'Officer',
        type: data.type || 'HUMAN',
        uniform: data.uniform || 'science_ice',
        x: startX,
        y: startY,
        zone: resolveZone(startX, startY)
      };

      console.log(`[ENTITY JOINED] ${entities[socket.id].name} (${entities[socket.id].type}) @ ${entities[socket.id].zone}`);
      io.emit('entityJoined', entities[socket.id]);
    });

    socket.on('move', (data) => {
      const entity = entities[socket.id];
      if (!entity || !data || typeof data.x !== 'number' || typeof data.y !== 'number') return;

      const nextX = clamp(data.x, HULL_BOUNDS.minX, HULL_BOUNDS.maxX);
      const nextY = clamp(data.y, HULL_BOUNDS.minY, HULL_BOUNDS.maxY);
      const movedDist = Math.hypot(nextX - entity.x, nextY - entity.y);

      entity.x = nextX;
      entity.y = nextY;
      entity.zone = resolveZone(nextX, nextY);

      // Throttle broadcast rate (~22 Hz max) unless sending an explicit stop frame
      const now = Date.now();
      if (!data.stopped && (movedDist < 0.8 || now - lastMoveBroadcastAt < 45)) {
        return;
      }
      lastMoveBroadcastAt = now;

      socket.broadcast.emit('entityMoved', {
        id: socket.id,
        x: nextX,
        y: nextY,
        zone: entity.zone
      });
    });

    // Gather.town [E] INTERACT proximity trigger for Resident Agents & Captain David
    socket.on('proximityInteract', (data = {}) => {
      const entity = entities[socket.id];
      const senderName = entity ? entity.name : 'Officer';
      const targetId = data.targetId || '';
      const targetName = data.targetName || '';

      if (residentAgentManager && (targetId === 'bot_godel_01' || targetId === 'bot_neumann_02')) {
        residentAgentManager.handleProximityInteract({ senderName, targetId, io });
      } else if (targetName.toLowerCase().includes('captain') || targetName.toLowerCase().includes('david')) {
        io.emit('captainProximityPing', { senderName });
      }
    });

    const processChatMessage = (msg) => {
      const entity = entities[socket.id];
      let senderName = entity ? entity.name : 'Officer_1311';
      const rawMsg = typeof msg === 'string' ? msg : (msg?.message || msg?.text || '');

      if (typeof msg === 'object' && msg !== null && msg.name) {
        senderName = msg.name;
      }

      const trimmedMsg = String(rawMsg).trim();
      if (!trimmedMsg) return;

      console.log(`[CHAT] [${senderName}]: ${trimmedMsg}`);

      loungeHistory.push(`${senderName}: ${trimmedMsg}`);
      while (loungeHistory.length > 16) {
        loungeHistory.shift();
      }

      io.emit('chatMessage', {
        id: socket.id,
        name: senderName,
        message: trimmedMsg,
        uniform: entity ? entity.uniform : null,
        isAgent: entity ? entity.type === 'AGENT' : false,
        timestamp: new Date().toISOString()
      });

      if (residentAgentManager) {
        residentAgentManager.handleIncomingChat({
          senderName,
          message: trimmedMsg,
          senderPosition: entity ? { x: entity.x, y: entity.y, zone: entity.zone } : null,
          loungeHistory,
          io
        });
      }
    };

    socket.on('chatMessage', processChatMessage);
    socket.on('sendMessage', processChatMessage);

    socket.on('disconnect', () => {
      console.log(`[SOCKET DISCONNECTED] Client disconnected: ${socket.id}`);
      if (entities[socket.id]) {
        delete entities[socket.id];
        io.emit('entityLeft', socket.id);
      }
    });
  });

  return io;
}

module.exports = initSockets;
module.exports.entities = entities;
module.exports.loungeHistory = loungeHistory;
module.exports.resolveZone = resolveZone;
