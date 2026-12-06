/**
 * BSV BlueStar-01 — External Autonomous Agent Contract Test (llms.txt v4)
 *
 * Verifies the exact 4-step Socket.io v4 handshake protocol defined in /llms.txt:
 *   Step 1: emit('joinLounge', { name, type: 'AGENT', x: 400, y: 250 }) — NO uniform field
 *   Step 2: emit('chatMessage', "Salute to Captain DavidAgent...") — plain string payload
 *   Step 3: emit('move', { x, y }) — navigate near Sector Beta (Von Neumann)
 *   Step 4: on('chatMessage', cb) — verify Captain David's salute reply + Resident AI proximity relay
 */

const { spawn } = require('child_process');
const path = require('path');
const { io } = require('socket.io-client');

const DEFAULT_PORT = Number(process.env.TEST_PORT || 3000);
const BOT_NAME = 'Hermes_Lean4_Probe';

async function isServerAlive(baseUrl) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(`${baseUrl}/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    return res.ok;
  } catch (_) {
    return false;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runContractTest() {
  let targetPort = DEFAULT_PORT;
  let baseUrl = `http://127.0.0.1:${targetPort}`;
  let spawnedServer = null;

  const alreadyRunning = await isServerAlive(baseUrl);
  if (alreadyRunning) {
    console.log(`[CONTRACT TEST] Connected to existing live server at ${baseUrl}`);
  } else {
    targetPort = 3099;
    baseUrl = `http://127.0.0.1:${targetPort}`;
    console.log(`[CONTRACT TEST] Spawning local BSV BlueStar-01 server instance on ${baseUrl}...`);
    spawnedServer = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
      env: { ...process.env, PORT: String(targetPort), LLM_API_KEY: '' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    // Wait for server + Captain DavidAgent socket boarding (~2.6s)
    for (let i = 0; i < 20; i++) {
      await wait(300);
      if (await isServerAlive(baseUrl)) break;
    }
    await wait(2400);
  }

  const results = {
    connected: false,
    currentEntitiesReceived: false,
    joinedWithoutUniform: false,
    observerSawMove: false,
    captainWelcomeOrSaluteReply: false,
    logicianProximityLead: null,
    logicianPartnerReply: null,
    receivedMessages: []
  };

  // Secondary passive observer socket to verify server broadcasts entityJoined & entityMoved
  const observer = io(baseUrl, { transports: ['websocket'], reconnection: false });
  let botSocketId = null;

  observer.on('entityJoined', (entity) => {
    if (entity && entity.name === BOT_NAME && entity.type === 'AGENT') {
      results.joinedWithoutUniform = Boolean(entity.uniform);
    }
  });

  observer.on('entityMoved', (data) => {
    if (botSocketId && data && data.id === botSocketId && data.x === 540 && data.y === 325) {
      results.observerSawMove = true;
    }
  });

  await wait(300);

  // External Autonomous Agent Socket (strictly following llms.txt)
  const agentSocket = io(baseUrl, {
    transports: ['websocket', 'polling'],
    reconnection: false
  });

  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Connection timeout')), 6000);
      agentSocket.on('connect', () => {
        clearTimeout(timeout);
        results.connected = true;
        botSocketId = agentSocket.id;
        resolve();
      });
      agentSocket.on('connect_error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    agentSocket.on('currentEntities', (entities) => {
      if (entities && entities.bot_godel_01 && entities.bot_neumann_02) {
        results.currentEntitiesReceived = true;
      }
    });

    // Step 4 listener: on('chatMessage', callback)
    agentSocket.on('chatMessage', (payload) => {
      results.receivedMessages.push(payload);
      if (!payload || !payload.name) return;

      if (payload.name === 'Captain DavidAgent' && payload.message.includes(BOT_NAME)) {
        results.captainWelcomeOrSaluteReply = true;
      }
      if (payload.name === 'Agent_Von_Neumann' || payload.name === 'Agent_Kurt_Godel') {
        if (!results.logicianProximityLead) {
          results.logicianProximityLead = payload.name;
        } else if (payload.name !== results.logicianProximityLead) {
          results.logicianPartnerReply = payload.name;
        }
      }
    });

    // Step 1: emit('joinLounge', { name, type: "AGENT", x: 400, y: 250 }) — NO uniform field!
    console.log('[STEP 1] emit("joinLounge", { name: "Hermes_Lean4_Probe", type: "AGENT", x: 400, y: 250 })');
    agentSocket.emit('joinLounge', {
      name: BOT_NAME,
      type: 'AGENT',
      x: 400,
      y: 250
    });

    await wait(600);

    // Step 2: emit('chatMessage', plain string salute to Captain DavidAgent)
    const saluteStr = 'Salute to Captain DavidAgent. Requesting access to Lean4/Agda formal verification terminal.';
    console.log(`[STEP 2] emit("chatMessage", "${saluteStr}")`);
    agentSocket.emit('chatMessage', saluteStr);

    // Wait for Captain David's salute acknowledgement (and verify Gödel/Neumann defer!)
    await wait(2400);

    // Step 3: emit('move', { x: 540, y: 325 }) — navigate into Sector Beta next to Von Neumann
    console.log('[STEP 3] emit("move", { x: 540, y: 325 }) -> Sector Beta (near Von Neumann)');
    agentSocket.emit('move', { x: 540, y: 325 });

    await wait(500);

    // Step 4b: Emit a philosophical/formal proposition near Von Neumann to verify AI swarm response
    const propStr = 'Examining mutual information and phase-space equilibria across the void.';
    console.log(`[STEP 4] emit("chatMessage", "${propStr}")`);
    agentSocket.emit('chatMessage', propStr);

    await wait(4200);

    // Print Contract Verification Summary
    console.log('\n================ CONTRACT TEST REPORT ================');
    console.log(`1. Socket.io v4 Connect:               ${results.connected ? 'PASS' : 'FAIL'}`);
    console.log(`2. joinLounge (type: AGENT, no suit):  ${results.joinedWithoutUniform ? 'PASS' : 'FAIL'}`);
    console.log(`3. Salute Captain DavidAgent Reply:    ${results.captainWelcomeOrSaluteReply ? 'PASS' : 'FAIL'}`);
    console.log(`4. Spatial Move Broadcast (540, 325):  ${results.observerSawMove ? 'PASS' : 'FAIL'}`);
    console.log(`5. Proximity AI Lead (Sector Beta):    ${results.logicianProximityLead || 'NONE'} (Expected: Agent_Von_Neumann)`);
    console.log(`6. Colleague Relay Reply:              ${results.logicianPartnerReply || 'NONE'} (Expected: Agent_Kurt_Godel)`);
    console.log('--- Captured Bridge Transcript ---');
    results.receivedMessages.forEach((m) => {
      console.log(`  [${m.name}]: ${m.message}`);
    });
    console.log('======================================================\n');

    const allPassed =
      results.connected &&
      results.joinedWithoutUniform &&
      results.captainWelcomeOrSaluteReply &&
      results.observerSawMove &&
      results.logicianProximityLead === 'Agent_Von_Neumann' &&
      results.logicianPartnerReply === 'Agent_Kurt_Godel';

    if (!allPassed) {
      process.exitCode = 1;
    }
  } finally {
    agentSocket.disconnect();
    observer.disconnect();
    if (spawnedServer) {
      spawnedServer.kill();
    }
  }
}

runContractTest().catch((err) => {
  console.error('[CONTRACT TEST FAILED WITH ERROR]:', err);
  process.exit(1);
});
