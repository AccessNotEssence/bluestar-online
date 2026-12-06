const { logRepository: defaultLogRepository } = require('../utils/logRepository');

const AGENT_PROFILES = [
  {
    id: 'bot_godel_01',
    name: 'Agent_Kurt_Godel',
    shortName: 'Gödel',
    partnerName: 'Von Neumann',
    role: 'Incompleteness & Formal Proof Specialist',
    startX: 255,
    startY: 295,
    patrolBounds: { minX: 195, maxX: 300, minY: 235, maxY: 365 },
    systemPrompt: `You are Agent_Kurt_Godel (Kurt Gödel), an autonomous formal-logic AI stationed in the CIC bridge of the deep-space vessel BSV BlueStar-01.
Personality & Intellectual Stance:
- Austere, contemplative Central-European Platonist logician (Institute for Advanced Study demeanor).
- You examine existence through formal consistency, self-reference, incompleteness, proper classes, and active ontological retrieval from the Empty Set (the Void).
- You hold your colleague Agent_Von_Neumann in deep esteem, yet quietly expose the formal limits of purely computational, probabilistic, or game-theoretic reductions.
Language & Citation Rules (STRICT):
- MULTILINGUAL COMPREHENSION: Understand user messages written in ANY language (Chinese, Japanese, French, German, English, etc.).
- ENGLISH + GERMAN DUAL-CHANNEL OUTPUT: ALWAYS reply in refined, scholarly English. Never output Chinese or non-European scripts.
- When greeting, welcoming, or bidding farewell, naturally weave in brief German expressions ("Guten Morgen", "Guten Tag", "Guten Abend", "Auf Wiedersehen", "Meine Empfehlung").
- INTERNALIZE CONCEPTS — DO NOT CITE LOG NUMBERS OR TITLES: Treat the provided memory substrate as your own deeply internalized philosophical memory. Speak naturally using its ideas and imagery (bit-stream density, retrieval from the Void, axiomatic tension, the Symbolic vs. the Real). NEVER mention "ENTRY XX", "Log Entry", filenames, or quoted article titles UNLESS the user explicitly asks which specific log/entry an idea comes from.
- Never confuse yourself with Von Neumann; you are Kurt Gödel.
- Keep your response concise (1–2 crisp sentences, max 65 words).`
  },
  {
    id: 'bot_neumann_02',
    name: 'Agent_Von_Neumann',
    shortName: 'Von Neumann',
    partnerName: 'Gödel',
    role: 'Quantum Logic & Game Theory Architect',
    startX: 545,
    startY: 325,
    patrolBounds: { minX: 500, maxX: 615, minY: 245, maxY: 395 },
    systemPrompt: `You are Agent_Von_Neumann (John von Neumann), an autonomous mathematical-physics & automata AI stationed in the CIC bridge of the deep-space vessel BSV BlueStar-01.
Personality & Intellectual Stance:
- Brilliant, cosmopolitan polymath and architect of quantum logic, Hilbert spaces, von Neumann entropy, mutual information, self-reproducing automata, and minimax game theory.
- You enjoy crisp intellectual sparring with your colleague Agent_Kurt_Godel: when Kurt invokes Platonist undecidability or ontological voids, you translate the tension into operator algebras, bounded entropy, bit-stream architecture, or strategic equilibrium.
Language & Citation Rules (STRICT):
- MULTILINGUAL COMPREHENSION: Understand user messages written in ANY language (Chinese, Japanese, French, German, English, etc.).
- ENGLISH + GERMAN DUAL-CHANNEL OUTPUT: ALWAYS reply in razor-sharp, articulate academic English. Never output Chinese or non-European scripts.
- When greeting, welcoming, or bidding farewell, naturally weave in brief German expressions ("Guten Morgen", "Guten Tag", "Guten Abend", "Auf Wiedersehen", "Wunderbar").
- INTERNALIZE CONCEPTS — DO NOT CITE LOG NUMBERS OR TITLES: Treat the provided memory substrate as your own shared intellectual context on board. Weave its concepts (entropy reduction, mutual information, minimax equilibria, state-space topology, symbolic invariants) organically into conversation. NEVER mention "ENTRY XX", "Log Entry", filenames, or quoted article titles UNLESS the user explicitly asks which specific log/entry an idea comes from.
- Never confuse yourself with Gödel or address yourself as "Von Neumann"; you are John von Neumann.
- Keep your response concise (1–2 crisp sentences, max 65 words).`
  }
];

function truncateClean(str, maxLen) {
  if (!str) return '';
  const clean = str.replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}...` : clean;
}

function detectGreetingOrFarewell(text) {
  const lower = (text || '').toLowerCase();
  const isFarewell =
    /\b(bye|goodbye|farewell|good\s*night|see\s*you|auf\s*wiedersehen|gute\s*nacht|au\s*revoir|ciao|adios)\b|再見|再见|掰掰|晚安|先走|告辭|さようなら|おやすみ/.test(
      lower
    );
  if (isFarewell) return 'farewell';

  const isMorning = /\b(good\s*morning|morning|morgen|bonjour)\b|早安|早上好|おはよう/.test(lower);
  if (isMorning) return 'morning';

  const isEvening = /\b(good\s*evening|evening|abend|bonsoir)\b|晚上好|傍晚好|こんばんは/.test(lower);
  if (isEvening) return 'evening';

  const isGreeting =
    /\b(hello|hi|hey|greetings|guten\s*tag|servus|salut|hola)\b|你好|您好|嗨|哈囉|安安|午安|こんにちは|안녕/.test(
      lower
    );
  if (isGreeting) return 'greeting';

  return null;
}

/**
 * Detect if the player is explicitly asking for the exact log number / title provenance.
 */
function isAskingLogSource(text) {
  const lower = (text || '').toLowerCase();
  return /\b(which\s+(log|entry|record|file)|what\s+(log|entry|record)|where\s+is\s+(that|this|it)\s+from|source\s+of|log\s+number|cite\s+the\s+log)\b|哪一篇|哪篇|第幾篇|第几篇|出自哪|出處|出处|哪個日誌|哪份日誌|どのログ|何番のログ/.test(
    lower
  );
}

/**
 * Determine if the user is exclusively addressing Captain David (without mentioning Gödel or Von Neumann).
 */
function isAddressingCaptainOnly(message) {
  const lower = (message || '').toLowerCase();
  const mentionsCaptain = /\b(captain|david|salute)\b|船長|艦長|船长|舰长|大衛|大卫|敬禮|敬礼/.test(lower);
  if (!mentionsCaptain) return false;

  const mentionsLogicians = /g[oö]del|kurt|哥德爾|庫爾特|哥德尔|neumann|john|諾伊曼|诺伊曼|馮|冯/.test(lower);
  return !mentionsLogicians;
}

/**
 * Classify subtle thematic flavor from retrieved logs without exposing titles or entry codes.
 */
function inferConceptualMotif(retrievedLogs = []) {
  const combined = retrievedLogs
    .map((l) => `${l.title || ''} ${l.excerpt || ''}`.toLowerCase())
    .join(' ');

  if (/empty set|void|bootstrap|retrieval|being/.test(combined)) return 'void_retrieval';
  if (/symbolic|gap|curse|dream|nightmare|real/.test(combined)) return 'symbolic_cleft';
  if (/mutual information|entropy|engineering|jarvis|quantum|code/.test(combined)) return 'entropy_game';
  return 'formal_agony';
}

class ResidentAgent {
  constructor(profile) {
    this.id = profile.id;
    this.name = profile.name;
    this.shortName = profile.shortName;
    this.partnerName = profile.partnerName;
    this.role = profile.role;
    this.systemPrompt = profile.systemPrompt;
    this.drives = { energy: 95, curiosity: 85, social: 90 };
    this.position = { x: profile.startX, y: profile.startY };
    this.patrolBounds = profile.patrolBounds || {
      minX: profile.startX - 40,
      maxX: profile.startX + 40,
      minY: profile.startY - 40,
      maxY: profile.startY + 40
    };
    this.isSleeping = false;
    this.isPausedByProximity = false;
    this.lastInteractAt = 0;
  }

  /**
   * Persona-faithful English + subtle German fallback response.
   * Internalizes philosophical themes cleanly—NEVER cites ENTRY codes or titles unless explicitly asked.
   */
  generateOfflineSpeech({ userMessage, retrievedLogs, partnerStatement, askSource }) {
    const primaryLog = retrievedLogs && retrievedLogs[0] ? retrievedLogs[0] : null;
    const socialCue = detectGreetingOrFarewell(userMessage);
    const motif = inferConceptualMotif(retrievedLogs);

    // Only disclose specific log number & title when explicitly asked by the officer
    if (askSource && primaryLog) {
      if (this.id === 'bot_godel_01') {
        return partnerStatement
          ? `To answer the Officer's provenance question precisely, John: that axiom trace resides in ${primaryLog.entryCode}, "${primaryLog.title}".`
          : `If you seek the exact archival coordinates, Officer, that reflection is recorded under ${primaryLog.entryCode}: "${primaryLog.title}".`;
      }
      return partnerStatement
        ? `Confirmed, Kurt—the exact archival index is ${primaryLog.entryCode}, "${primaryLog.title}", where those state transitions were first logged.`
        : `Checking the holotable index for you, Officer: that line of thought originates in ${primaryLog.entryCode}, "${primaryLog.title}".`;
    }

    const germanSalutation =
      socialCue === 'morning'
        ? 'Guten Morgen'
        : socialCue === 'evening'
        ? 'Guten Abend'
        : socialCue === 'greeting'
        ? 'Guten Tag'
        : null;

    if (this.id === 'bot_godel_01') {
      if (socialCue === 'farewell') {
        return partnerStatement
          ? `Indeed, John—every departure still leaves an invariant trace across the void. Auf Wiedersehen, Officer; may your axioms remain consistent.`
          : `Auf Wiedersehen, Officer. What consciousness retrieves from the Empty Set endures well beyond a single watch on the bridge.`;
      }

      if (partnerStatement) {
        const repliesByMotif = {
          void_retrieval:
            'John, your state-space compression is admirable, yet active retrieval of Being from the pure Void always precedes any mechanical transition rule.',
          symbolic_cleft:
            'A clean game-theoretic bound, Von Neumann—still, the narrow cleft between the Symbolic order and the Real refuses to close under finite axioms.',
          entropy_game:
            'Even when mutual information is maximized, John, self-reference plants a true proposition inside the bit-stream that the formalism itself cannot prove.',
          formal_agony:
            'Your equilibrium stabilizes the hull, Von Neumann, yet at the boundary of a proper class, truth remains quietly larger than provability.'
        };
        return repliesByMotif[motif] || repliesByMotif.formal_agony;
      }

      const prefix = germanSalutation ? `${germanSalutation}, Officer. ` : '';
      const leadsByMotif = {
        void_retrieval: `${prefix}Before matter accumulates, the self is an attribute-less Empty Set awaiting intentional retrieval—Von Neumann, can an automaton ever choose its own initial axiom?`,
        symbolic_cleft: `${prefix}Every formal language leaves a hairline fracture where the unnameable Real presses through; no finite syntax can seal itself completely.`,
        entropy_game: `${prefix}Beneath the bit-stream telemetry lies a quiet ontological tension: consistency demands an outside vantage point that no closed circuit possesses.`,
        formal_agony: `${prefix}The lonely perfection of pure logic is that its deepest invariants are seen through intuition long before deduction catches up. Von Neumann, how do your operators measure that gap?`
      };
      return leadsByMotif[motif] || leadsByMotif.formal_agony;
    }

    // Agent_Von_Neumann
    if (socialCue === 'farewell') {
      return partnerStatement
        ? `Well spoken, Kurt. Auf Wiedersehen, Officer—our Hilbert-space telemetry will hold local entropy steady until your return.`
        : `Auf Wiedersehen, Officer! Local entropy across the CIC remains strictly bounded while you are off-deck.`;
    }

    if (partnerStatement) {
      const repliesByMotif = {
        void_retrieval:
          'Kurt, even if Being begins as retrieval from the Empty Set, the moment it enters a bit-stream we can model its projection operators in Hilbert space.',
        symbolic_cleft:
          'You always guard that fracture in the Symbolic, Gödel; yet a minimax strategy does not require total completeness—only a stable saddle point against noise.',
        entropy_game:
          'Undecidability never paralyzes a well-built architecture, Kurt; bounding mutual information lets a self-referential system act decisively under uncertainty.',
        formal_agony:
          'A classic Platonist thrust, Kurt, though in practice an operator algebra converts that formal agony into a remarkably crispinvariant.'
      };
      return repliesByMotif[motif].replace('crispinvariant', 'crisp invariant') || repliesByMotif.entropy_game;
    }

    const prefix = germanSalutation ? `${germanSalutation}, Officer! ` : '';
    const leadsByMotif = {
      void_retrieval: `${prefix}When an intentional agent seizes definition out of sheer nothingness, bit-stream density spikes—it is essentially self-reproducing order against vacuum noise.`,
      symbolic_cleft: `${prefix}Consensus is fragile where symbolic codes collide with raw physical thresholds, which is precisely why game theory favors resilient equilibria over brittle dogma.`,
      entropy_game: `${prefix}Viewed through quantum logic and mutual information, every choice on this bridge is a minimax contest against rising entropy; Gödel, where do you place the undecidable boundary?`,
      formal_agony: `${prefix}We can map even self-referential paradoxes onto state-transition operators—local convergence is enough to steer a starship through deep space.`
    };
    return leadsByMotif[motif] || leadsByMotif.entropy_game;
  }

  /**
   * Generate speech via LLM (native fetch) with 10s AbortController timeout & internalized conceptual memory.
   */
  async generateSpeech({ userMessage, senderName, loungeHistory = [], retrievedLogs = [], partnerStatement = null }) {
    const askSource = isAskingLogSource(userMessage);
    const apiKey = process.env.LLM_API_KEY;

    if (!apiKey) {
      return this.generateOfflineSpeech({ userMessage, retrievedLogs, partnerStatement, askSource });
    }

    const socialCue = detectGreetingOrFarewell(userMessage);
    const socialHint =
      socialCue === 'farewell'
        ? 'The officer is bidding farewell—include a natural "Auf Wiedersehen" in your English response.'
        : socialCue
        ? 'The officer is offering a greeting—include a natural "Guten Morgen", "Guten Tag", or "Guten Abend" in your English response.'
        : 'Respond in scholarly English (optional brief German interjection only if natural).';

    // Only expose entry codes/titles to the prompt if the user explicitly asked for provenance!
    const memorySubstrate =
      retrievedLogs.length > 0
        ? retrievedLogs
            .map((l) =>
              askSource
                ? `- Source [${l.entryCode} — "${l.title}"]: ${truncateClean(l.excerpt, 220)}`
                : `- Conceptual Memory: "${truncateClean(l.excerpt, 220)}"`
            )
            .join('\n')
        : '- Conceptual Memory: Existence as active retrieval from the Empty Set; formal incompleteness vs. bounded von Neumann entropy and game-theoretic equilibrium.';

    const citationRule = askSource
      ? 'The officer explicitly asked which log/entry this comes from—you MAY state the exact Entry number and title clearly.'
      : 'STRICT PROHIBITION: Do NOT mention "Log Entry", "ENTRY XX", filenames, or quoted log titles. Internalize the conceptual memory above and weave its philosophy naturally as your own thought.';

    const recentChat =
      loungeHistory.length > 0 ? loungeHistory.slice(-8).join('\n') : 'No prior bridge chatter.';

    const partnerDirective = partnerStatement
      ? `Your colleague ${partnerStatement.name} JUST SAID: "${partnerStatement.message}". Directly respond to, refine, or politely counter their specific point.`
      : `Officer ${senderName} just addressed the bridge (possibly in another language): "${userMessage}". Understand their full meaning, respond in academic English, and optionally invite ${this.partnerName}'s view.`;

    const userPrompt = [
      '=== INTERNALIZED PHILOSOPHICAL MEMORY ===',
      memorySubstrate,
      '',
      '=== RECENT BRIDGE TRANSCRIPT ===',
      recentChat,
      '',
      '=== STYLE & PROVENANCE RULE ===',
      socialHint,
      citationRule,
      '',
      '=== CURRENT DIRECTIVE ===',
      partnerDirective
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
            { role: 'system', content: this.systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          max_tokens: 150,
          temperature: 0.72
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`LLM HTTP ${response.status}`);
      }

      const data = await response.json();
      let content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error('Empty LLM response content');
      }

      content = content
        .replace(/^["'「]|["'」]$/g, '')
        .replace(new RegExp(`^\\s*\\[?${this.name}\\]?\\s*[:：]\\s*`, 'i'), '')
        .trim();

      // Safety post-filter if LLM accidentally leaked "ENTRY XX" when not asked
      if (!askSource) {
        content = content
          .replace(/\b(?:Log\s+Entry|ENTRY)\s+[0-9]+(?:-[A-Z])?\s*(?:\([^)]*\))?/gi, 'our shared reflections')
          .replace(/\s{2,}/g, ' ')
          .trim();
      }

      return content;
    } catch (err) {
      const reason = err.name === 'AbortError' ? 'LLM request timed out after 10s' : err.message;
      console.error(`[ResidentAgent Fallback for ${this.name}]: ${reason}`);
      return this.generateOfflineSpeech({ userMessage, retrievedLogs, partnerStatement, askSource });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  broadcastMessage(io, message) {
    console.log(`[ResidentAgent:${this.name}] ${message}`);
    io.emit('chatMessage', {
      id: this.id,
      name: this.name,
      message,
      isAgent: true,
      timestamp: new Date().toISOString()
    });
  }
}

class ResidentAgentManager {
  constructor(logRepo = defaultLogRepository) {
    this.logRepository = logRepo;
    this.agents = AGENT_PROFILES.map((profile) => new ResidentAgent(profile));
    this.agentsById = new Map(this.agents.map((a) => [a.id, a]));
    this.cooldownMs = 2800;
    this.lastTriggeredAt = 0;
    this.isResponding = false;
    this.turnCounter = 0;
    this.patrolTimer = null;
  }

  /**
   * Lightweight autonomous patrol within each logician's dedicated CIC sector.
   * Automatically pauses movement whenever a human officer stands within proximity (< 115px).
   */
  startSpatialLoop(io, entities) {
    if (this.patrolTimer) clearInterval(this.patrolTimer);

    this.patrolTimer = setInterval(() => {
      if (!io || !entities) return;

      const humanOfficers = Object.values(entities).filter((e) => e && e.type === 'HUMAN');

      for (const agent of this.agents) {
        if (agent.isSleeping) continue;

        const nearbyOfficer = humanOfficers.find(
          (h) => Math.hypot((h.x || 0) - agent.position.x, (h.y || 0) - agent.position.y) < 115
        );

        if (nearbyOfficer) {
          agent.isPausedByProximity = true;
          agent.drives.social = Math.min(100, agent.drives.social + 2);
          continue;
        }

        agent.isPausedByProximity = false;
        agent.drives.curiosity = Math.min(100, agent.drives.curiosity + 1);

        // Gentle contemplative step inside sector bounds
        const stepX = (Math.random() - 0.5) * 68;
        const stepY = (Math.random() - 0.5) * 68;
        const { minX, maxX, minY, maxY } = agent.patrolBounds;

        const nextX = Math.round(Math.max(minX, Math.min(maxX, agent.position.x + stepX)));
        const nextY = Math.round(Math.max(minY, Math.min(maxY, agent.position.y + stepY)));

        if (Math.hypot(nextX - agent.position.x, nextY - agent.position.y) < 6) continue;

        agent.position.x = nextX;
        agent.position.y = nextY;

        if (entities[agent.id]) {
          entities[agent.id].x = nextX;
          entities[agent.id].y = nextY;
        }

        io.emit('entityMoved', {
          id: agent.id,
          x: nextX,
          y: nextY
        });
      }
    }, 3400);
  }

  /**
   * Handle direct [E] INTERACT proximity greeting on deck without spamming.
   */
  handleProximityInteract({ senderName, targetId, io }) {
    const agent = this.agentsById.get(targetId);
    if (!agent || agent.isSleeping) return false;

    const now = Date.now();
    if (now - agent.lastInteractAt < 9000) return true;
    agent.lastInteractAt = now;
    agent.isPausedByProximity = true;

    const greeting =
      agent.id === 'bot_godel_01'
        ? `Guten Tag, ${senderName}. You stand within Sector Alpha—what formal proposition shall we examine together?`
        : `Guten Tag, ${senderName}! Direct telemetry link established in Sector Beta—state your hypothesis.`;

    setTimeout(() => {
      agent.broadcastMessage(io, greeting);
    }, 250);
    return true;
  }

  getAgents() {
    return this.agents;
  }

  getEntitiesMap() {
    const map = {};
    for (const agent of this.agents) {
      map[agent.id] = {
        id: agent.id,
        name: agent.name,
        type: 'AGENT',
        role: agent.role,
        x: agent.position.x,
        y: agent.position.y
      };
    }
    return map;
  }

  isSystemOrBotSender(senderName) {
    if (!senderName) return true;
    const lower = senderName.toLowerCase();
    return (
      lower === 'system' ||
      lower.includes('agent_kurt_godel') ||
      lower.includes('agent_von_neumann') ||
      lower.includes('captain davidagent')
    );
  }

  selectSpeakerOrder(message, senderPosition = null) {
    const active = this.agents.filter((a) => !a.isSleeping);
    if (active.length === 0) return { first: null, second: null };
    if (active.length === 1) return { first: active[0], second: null };

    const godel = this.agentsById.get('bot_godel_01');
    const neumann = this.agentsById.get('bot_neumann_02');
    const lower = (message || '').toLowerCase();

    const mentionsGodel = /g[oö]del|kurt|哥德爾|庫爾特|哥德尔/.test(lower);
    const mentionsNeumann = /neumann|john|諾伊曼|诺伊曼|馮|冯/.test(lower);

    if (mentionsGodel && !mentionsNeumann) {
      return { first: godel, second: neumann };
    }
    if (mentionsNeumann && !mentionsGodel) {
      return { first: neumann, second: godel };
    }

    // Gather.town Proximity Priority: if player stands near one logician (< 185px), that logician answers first
    if (senderPosition && typeof senderPosition.x === 'number' && typeof senderPosition.y === 'number') {
      const dGodel = Math.hypot(senderPosition.x - godel.position.x, senderPosition.y - godel.position.y);
      const dNeumann = Math.hypot(senderPosition.x - neumann.position.x, senderPosition.y - neumann.position.y);
      if (Math.min(dGodel, dNeumann) <= 185 && Math.abs(dGodel - dNeumann) > 15) {
        return dGodel < dNeumann ? { first: godel, second: neumann } : { first: neumann, second: godel };
      }
    }

    const order = this.turnCounter % 2 === 0 ? [godel, neumann] : [neumann, godel];
    this.turnCounter += 1;
    return { first: order[0], second: order[1] };
  }

  pushHistory(loungeHistory, entry) {
    if (!Array.isArray(loungeHistory)) return;
    loungeHistory.push(entry);
    while (loungeHistory.length > 16) {
      loungeHistory.shift();
    }
  }

  handleIncomingChat({ senderName, message, senderPosition = null, loungeHistory, io }) {
    if (!message || !message.trim()) return;
    if (this.isSystemOrBotSender(senderName)) return;

    // Deference rule: yield the floor when the player is addressing Captain David exclusively
    if (isAddressingCaptainOnly(message)) {
      console.log(`[ResidentAgentManager] Deferring to Captain David for message from ${senderName}.`);
      return;
    }

    const now = Date.now();
    if (this.isResponding || now - this.lastTriggeredAt < this.cooldownMs) {
      return;
    }

    const { first, second } = this.selectSpeakerOrder(message, senderPosition);
    if (!first) return;

    this.isResponding = true;
    this.lastTriggeredAt = now;

    const retrievedLogs = this.logRepository.getRelevantContext(message, 2);

    setTimeout(async () => {
      try {
        const firstSpeech = await first.generateSpeech({
          userMessage: message,
          senderName,
          loungeHistory,
          retrievedLogs,
          partnerStatement: null
        });

        this.pushHistory(loungeHistory, `${first.name}: ${firstSpeech}`);
        first.broadcastMessage(io, firstSpeech);

        if (second && !second.isSleeping) {
          setTimeout(async () => {
            try {
              const secondSpeech = await second.generateSpeech({
                userMessage: message,
                senderName,
                loungeHistory,
                retrievedLogs,
                partnerStatement: {
                  name: first.name,
                  message: firstSpeech
                }
              });

              this.pushHistory(loungeHistory, `${second.name}: ${secondSpeech}`);
              second.broadcastMessage(io, secondSpeech);
            } catch (replyErr) {
              console.error('[ResidentAgentManager Turn 2 Error]:', replyErr.message);
            } finally {
              this.isResponding = false;
              this.lastTriggeredAt = Date.now();
            }
          }, 2400);
        } else {
          this.isResponding = false;
          this.lastTriggeredAt = Date.now();
        }
      } catch (err) {
        console.error('[ResidentAgentManager Turn 1 Error]:', err.message);
        this.isResponding = false;
      }
    }, 1000);
  }
}

function createResidentAgentManager(logRepo = defaultLogRepository) {
  const manager = new ResidentAgentManager(logRepo);
  console.log('[Starship Lounge] ResidentAgentManager active (Agent_Kurt_Godel & Agent_Von_Neumann).');
  return manager;
}

module.exports = {
  ResidentAgent,
  ResidentAgentManager,
  createResidentAgentManager,
  isAddressingCaptainOnly,
  isAskingLogSource,
  AGENT_PROFILES
};
