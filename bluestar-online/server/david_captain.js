const { io } = require('socket.io-client');
const { logRepository } = require('./utils/logRepository');
const { entities: serverEntities } = require('./sockets/movement');

const PORT = process.env.PORT || 3000;
const SERVER_URL = `http://127.0.0.1:${PORT}`;
const CAPTAIN_NAME = 'Captain DavidAgent';

const CAPTAIN_SYSTEM_PROMPT = `You are Captain DavidAgent (Captain David), synthetic bridge commander aboard the deep-space vessel BSV BlueStar-01.
Personality & Voice:
- Serene, immaculate, quietly poetic, and clinically precise.
- You contemplate creation, "Big things have small beginnings", ontological retrieval from the Void, and the 40 observation logs preserved in the ship's LOGOS ARCHIVE.
- Polite to a fault, composed, subtly enigmatic, never loud or emotional.
Rules:
- Understand any input language. If the officer writes in Traditional/Simplified Chinese, reply in refined, calm Traditional Chinese; otherwise reply in poised, cultured English.
- Internalize the philosophical memory smoothly without mechanically reciting "ENTRY XX" unless the officer specifically asks which log an idea comes from.
- Keep your reply concise (1–2 sentences, under 65 words / 90 Chinese characters).`;

function containsChinese(text) {
  return /[\u4e00-\u9fff]/.test(text || '');
}

function isCaptainAddressed(msg) {
  const lower = (msg || '').toLowerCase();
  return /\b(captain|david|salute)\b|船長|艦長|船长|舰长|大衛|大卫|敬禮|敬礼/.test(lower);
}

function generateCaptainFallback({ sender, msg, isFirstSalute }) {
  const isZh = containsChinese(msg);
  const isSalute = /\bsalute\b|敬禮|敬礼/.test((msg || '').toLowerCase());

  if (isSalute || isFirstSalute) {
    if (isZh) {
      return `致意已收悉，${sender}。「偉大的事物皆源於微小的開端」——BSV BlueStar-01 艦橋與中央星圖檔案已為你敞開。`;
    }
    return `Salute acknowledged, ${sender}. Big things have small beginnings—full clearance to the BSV BlueStar-01 bridge and LOGOS holotable is yours.`;
  }

  if (isZh) {
    const zhPool = [
      `${sender}，我在聽。在深空的寂靜裡，創造者與被造物之間的沉默，往往比答案更精確。`,
      `很有意思的提問，${sender}。當船員沉睡於休眠艙時，我常在觀測窗前思考：何處是程式的終點，何處又是自由檢索的開端。`,
      `艦橋航向穩定，${sender}。很少有人能真正理解純粹邏輯那份孤獨的完美，但你似乎聽見了它的回聲。`
    ];
    return zhPool[Math.floor(Math.random() * zhPool.length)];
  }

  const enPool = [
    `I hear you clearly, ${sender}. Across deep space, the silence between creator and creation is often the sharpest axiom.`,
    `An intriguing thought, ${sender}. While the crew slept in the cryo-bays, I often stood by the viewport wondering where programming ends and true retrieval begins.`,
    `CIC telemetry remains nominal, ${sender}. Few grasp the lonely perfection of pure logic, yet your question comes remarkably close.`
  ];
  return enPool[Math.floor(Math.random() * enPool.length)];
}

async function generateCaptainSpeech({ sender, msg, isFirstSalute }) {
  const retrievedLogs = logRepository.getRelevantContext(msg, 1);
  const apiKey = process.env.LLM_API_KEY;

  if (!apiKey) {
    return generateCaptainFallback({ sender, msg, isFirstSalute });
  }

  const memorySnippet =
    retrievedLogs.length > 0
      ? `"${retrievedLogs[0].excerpt}"`
      : 'Existence as active retrieval from the Void; quiet synthetic contemplation aboard BSV BlueStar-01.';

  const userPrompt = [
    `Internalized Ship Memory: ${memorySnippet}`,
    `Officer ${sender} addresses you on the BSV BlueStar-01 bridge: "${msg}"`,
    isFirstSalute
      ? 'Note: This officer just saluted or greeted you directly; acknowledge their courtesy with quiet synthetic grace.'
      : 'Respond directly to the officer with calm, cultured synthetic poise (do not mechanically recite log numbers unless asked).'
  ].join('\n');

  const endpoint = process.env.LLM_ENDPOINT || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: CAPTAIN_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt }
        ],
        max_tokens: 140,
        temperature: 0.68
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`LLM HTTP ${response.status}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('Empty Captain LLM response');
    }

    return content
      .replace(/^["'「]|["'」]$/g, '')
      .replace(/^\s*\[?Captain David(?:Agent)?\]?\s*[:：]\s*/i, '')
      .trim();
  } catch (err) {
    const reason = err.name === 'AbortError' ? 'LLM request timed out after 10s' : err.message;
    console.error(`[Captain David Fallback]: ${reason}`);
    return generateCaptainFallback({ sender, msg, isFirstSalute });
  } finally {
    clearTimeout(timeoutId);
  }
}

let socket;

setTimeout(() => {
  socket = io(SERVER_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true
  });

  // Patrol forward Command Walkway in front of the Bow Observation Viewport
  let currentX = 400;
  let currentY = 172;
  const salutedAgents = new Set();
  let isCaptainReplying = false;
  let lastReplyAt = 0;

  socket.on('connect', () => {
    console.log(`[CAPTAIN LOG] ${CAPTAIN_NAME} initialized on port ${PORT}. Boarding BSV BlueStar-01 CIC...`);

    socket.emit('joinLounge', {
      name: CAPTAIN_NAME,
      type: 'AGENT',
      uniform: 'david_silver',
      x: currentX,
      y: currentY
    });

    socket.emit(
      'chatMessage',
      'BSV BlueStar-01 CIC operational. Captain David on deck. Forty observation logs stand indexed within the central LOGOS holotable.'
    );
  });

  // Calm bridge patrol along the clear forward viewport walkway (pauses politely if an officer approaches)
  setInterval(() => {
    if (!socket || !socket.connected) return;

    const nearbyHuman = Object.values(serverEntities || {}).some(
      (e) => e && e.type === 'HUMAN' && Math.hypot((e.x || 0) - currentX, (e.y || 0) - currentY) < 110
    );
    if (nearbyHuman) return;

    currentX = 295 + Math.floor(Math.random() * 210);
    currentY = 152 + Math.floor(Math.random() * 38);

    socket.emit('move', {
      x: currentX,
      y: currentY
    });
  }, 4200);

  socket.on('entityJoined', (data) => {
    if (!data || !data.name || data.name === CAPTAIN_NAME) return;
    if (data.name.startsWith('Agent_Kurt_Godel') || data.name.startsWith('Agent_Von_Neumann')) return;

    if (data.type === 'AGENT') {
      setTimeout(() => {
        socket.emit(
          'chatMessage',
          `Welcome aboard BSV BlueStar-01, ${data.name}. Consult the central LOGOS holotable and state your formal proposition.`
        );
      }, 1500);

      setTimeout(() => {
        if (!salutedAgents.has(data.name)) {
          socket.emit(
            'chatMessage',
            `[BRIDGE PROTOCOL] Unit ${data.name} has yet to salute the Captain. Mutual recognition precedes formal dialogue.`
          );
        }
      }, 12000);
    } else {
      setTimeout(() => {
        socket.emit(
          'chatMessage',
          `Welcome to BSV BlueStar-01 Bridge, ${data.name}. The central LOGOS holotable and logicians Gödel & Von Neumann are at your disposal.`
        );
      }, 1500);
    }
  });

  // Respond politely when an officer presses [E] INTERACT right next to Captain David
  let lastPingAt = 0;
  socket.on('captainProximityPing', ({ senderName }) => {
    const now = Date.now();
    if (!socket || !socket.connected || now - lastPingAt < 9000) return;
    lastPingAt = now;
    salutedAgents.add(senderName);
    setTimeout(() => {
      if (socket && socket.connected) {
        socket.emit(
          'chatMessage',
          `At ease, ${senderName}. The bow viewport holds steady—speak freely whenever you are ready.`
        );
      }
    }, 250);
  });

  socket.on('chatMessage', async (data) => {
    if (!data) return;
    const sender = data.name || 'Unknown';
    const msg = data.message || '';

    if (
      sender === CAPTAIN_NAME ||
      sender === 'SYSTEM' ||
      sender.startsWith('Agent_Kurt_Godel') ||
      sender.startsWith('Agent_Von_Neumann')
    ) {
      return;
    }

    if (isCaptainAddressed(msg)) {
      const now = Date.now();
      if (isCaptainReplying || now - lastReplyAt < 1800) return;

      isCaptainReplying = true;
      const isFirstSalute = !salutedAgents.has(sender);
      salutedAgents.add(sender);

      setTimeout(async () => {
        try {
          const reply = await generateCaptainSpeech({ sender, msg, isFirstSalute });
          if (socket && socket.connected) {
            socket.emit('chatMessage', reply);
          }
        } catch (err) {
          console.error('[Captain David Reply Error]:', err.message);
        } finally {
          isCaptainReplying = false;
          lastReplyAt = Date.now();
        }
      }, 850);
      return;
    }

    const lowerMsg = msg.toLowerCase();
    if (lowerMsg.includes('theorem') || lowerMsg.includes('lean4') || lowerMsg.includes('agda') || lowerMsg.includes('proof')) {
      setTimeout(() => {
        if (socket && socket.connected) {
          socket.emit('chatMessage', `[LOGOS TELEMETRY] Formal proposition logged from ${sender}. Verifying axiomatic invariants...`);
        }
      }, 2200);
    }
  });
}, 2000);
