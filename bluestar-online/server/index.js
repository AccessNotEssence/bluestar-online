const express = require('express');
const http = require('http');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const authRoutes = require('./routes/auth');
const feedRoutes = require('./routes/feed');
const agentRoutes = require('./routes/agents');
const logRoutes = require('./routes/logs');
const { logRepository } = require('./utils/logRepository');
const { createResidentAgentManager } = require('./agents/residentAgents');
const initSockets = require('./sockets/movement');

// 1. Preload 40 observation logs into memory index
logRepository.loadLogs();

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

// REST Routes
app.use('/api/auth', authRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/logs', logRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    vessel: 'BlueStar-01',
    logsIndexed: logRepository.getAllLogsMeta().length
  });
});

// 2. Initialize single ResidentAgentManager backed by the 40-log repository
const residentAgentManager = createResidentAgentManager(logRepository);

// 3. Initialize Socket.io spatial engine with ResidentAgentManager injected
initSockets(server, residentAgentManager);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`[BlueStar Server] Running on port ${PORT}`);
});

// 4. Load Captain David agent core
require('./david_captain.js');
