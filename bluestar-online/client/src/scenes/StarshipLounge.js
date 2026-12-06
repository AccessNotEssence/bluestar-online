import Phaser from 'phaser';
import { io } from 'socket.io-client';
import LogArchiveModal from '../components/LogArchiveModal.js';
import SpatialAudio from '../components/SpatialAudio.js';
import {
  UNIFORMS_BY_ID,
  resolveEntityVisuals,
  createHologramAvatarHtml,
  registerHologramTextures
} from '../utils/hologramAvatars.js';

export default class StarshipLounge extends Phaser.Scene {
  constructor() {
    super('StarshipLounge');
    this.player = null;
    this.staticObstacles = null;
    this.cursors = null;
    this.wasd = null;
    this.keyE = null;
    this.targetPosition = null;
    this.socket = null;
    this.spatialAudio = null;
    this.otherEntities = {};
    this.entityVisualCache = {};
    this.hologramGlow = 0;
    this.holoCore = null;
    this.holoText = null;
    this.orreryRings = null;
    this.proximityGraphics = null;
    this.interactPrompt = null;
    this.activeInteractTarget = null;
    this.lastMoveEmitAt = 0;
    this.wasMovingLastFrame = false;
    this.coordText = null;
    this.sectorText = null;
    this.crewText = null;
    this.proxText = null;
    this.officerName = '';
    this.officerUniform = 'science_ice';
    this.holotablePos = { x: 400, y: 310 };
    this.spawnPos = { x: 400, y: 470 };
    this.serverUrl =
      import.meta.env.VITE_SERVER_URL ||
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:3000'
        : 'https://bluestar-online-server.onrender.com');
    this.logArchiveModal = null;
  }

  init(data) {
    const profile = data && data.userProfile ? data.userProfile : null;
    this.officerName =
      (profile && profile.displayName) ||
      localStorage.getItem('bluestar_officer_name') ||
      `Officer_${Math.floor(1000 + Math.random() * 9000)}`;
    const savedUniform =
      (profile && profile.uniform) || localStorage.getItem('bluestar_officer_uniform') || 'science_ice';
    this.officerUniform = UNIFORMS_BY_ID[savedUniform] ? savedUniform : 'science_ice';

    localStorage.setItem('bluestar_officer_name', this.officerName);
    localStorage.setItem('bluestar_officer_uniform', this.officerUniform);
  }

  create() {
    this.otherEntities = {};
    this.entityVisualCache = {};

    // Register pure-code Canvas textures & async custom PNG portrait loader
    registerHologramTextures(this);

    // Configure Arcade Physics world bounds matching CIC hull interior
    this.cameras.main.setBackgroundColor('#03060a');
    this.physics.world.setBounds(-84, 116, 968, 528);
    this.staticObstacles = this.physics.add.staticGroup();

    // 1. Render High-Precision 2D Military Starship CIC Blueprint & Static Colliders
    this.drawTacticalCicDeck();
    this.buildCicColliders();

    // 2. Central LOGOS Tactical Holotable (400, 310)
    this.createCentralLogosHolotable(this.holotablePos.x, this.holotablePos.y);

    // 2b. Gather.town Proximity Rings & Floating [E] INTERACT Prompt Layer
    this.proximityGraphics = this.add.graphics().setDepth(18);
    this.createInteractPrompt();

    // 3. Create Local Player Entity with Selected Uniform & Circular Sliding Physics
    const { x: startX, y: startY } = this.spawnPos;
    this.player = this.buildEntityContainer(startX, startY, {
      name: this.officerName,
      type: 'HUMAN',
      uniform: this.officerUniform,
      isSelf: true
    });
    this.physics.world.enable(this.player);
    this.player.body.setCircle(14, -14, -6);
    this.player.body.setCollideWorldBounds(true);

    // Collide smoothly against Armored Bulkheads, Holotable, Cryo-Bay, Airlock walls & Consoles
    this.physics.add.collider(this.player, this.staticObstacles, () => {
      if (this.targetPosition) {
        this.targetPosition = null;
        this.player.body.setVelocity(0, 0);
      }
    });

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    // 4. Initialize Log Archive Terminal & Socket.io Connection
    this.logArchiveModal = new LogArchiveModal(this.serverUrl);
    this.createChatUI();
    this.createHUD();

    this.socket = io(this.serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true
    });
    this.spatialAudio = new SpatialAudio(this.socket);

    this.socket.on('connect', () => {
      this.appendChatMessage('SYSTEM', 'LOGOS telemetry synchronized. CIC quantum channel online.');
      this.socket.emit('joinLounge', {
        name: this.officerName,
        type: 'HUMAN',
        uniform: this.officerUniform,
        x: startX,
        y: startY
      });
    });

    this.socket.on('currentEntities', (entities) => {
      Object.keys(entities).forEach((id) => {
        if (id !== this.socket.id) {
          this.addOrUpdateOtherEntity(id, entities[id]);
        }
      });
      this.updateHologramCount();
    });

    this.socket.on('entityJoined', (data) => {
      if (!data) return;
      if (this.socket && data.id === this.socket.id) return;
      this.addOrUpdateOtherEntity(data.id, data);
      this.appendChatMessage('SYSTEM', `${data.name} reported to Deck-01 CIC.`);
      this.updateHologramCount();
    });

    this.socket.on('entityMoved', (data) => {
      if (data && this.otherEntities[data.id]) {
        this.otherEntities[data.id].targetX = data.x;
        this.otherEntities[data.id].targetY = data.y;
      }
    });

    this.socket.on('entityLeft', (id) => {
      if (this.otherEntities[id]) {
        this.otherEntities[id].destroy();
        delete this.otherEntities[id];
        this.updateHologramCount();
      }
    });

    // Unified Chat Message listener with strict tri-part color consistency
    this.socket.on('chatMessage', (data) => {
      const senderName =
        typeof data === 'object' && data !== null
          ? data.name || data.senderName || data.agentName || 'Unknown'
          : 'Unknown';
      const message = typeof data === 'string' ? data : (data?.message || data?.text || '');
      if (!message) return;

      let targetEntity = null;
      if (this.socket && data?.id === this.socket.id) {
        targetEntity = this.player;
      } else if (data?.id && this.otherEntities[data.id]) {
        targetEntity = this.otherEntities[data.id];
      } else {
        targetEntity = Object.values(this.otherEntities).find((e) => e.entityName === senderName) || null;
      }

      const visual =
        (targetEntity && targetEntity.visual) ||
        this.entityVisualCache[senderName] ||
        resolveEntityVisuals({
          name: senderName,
          uniform: data?.uniform || null,
          type: data?.isAgent ? 'AGENT' : 'HUMAN'
        });

      this.entityVisualCache[senderName] = visual;
      this.appendChatMessage(senderName, message, visual);

      if (targetEntity) {
        this.showSpeechBubble(targetEntity, message, visual);
      }
    });

    // 5. Bind Controls (enableCapture = false so HTML inputs never lose WASD/Arrow keys)
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys(
      {
        up: Phaser.Input.Keyboard.KeyCodes.W,
        down: Phaser.Input.Keyboard.KeyCodes.S,
        left: Phaser.Input.Keyboard.KeyCodes.A,
        right: Phaser.Input.Keyboard.KeyCodes.D
      },
      false
    );
    this.keyE = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E, false);
    this.input.keyboard.clearCaptures();

    this._onFocusIn = (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
        if (this.input && this.input.keyboard) {
          this.input.keyboard.resetKeys();
          this.input.keyboard.enabled = false;
        }
      }
    };
    this._onFocusOut = () => {
      setTimeout(() => {
        if (!this.isInputFocused() && this.input && this.input.keyboard) {
          this.input.keyboard.enabled = true;
        }
      }, 0);
    };
    document.addEventListener('focusin', this._onFocusIn);
    document.addEventListener('focusout', this._onFocusOut);

    this._onWindowKeyDown = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== 'e' && e.key !== 'E') return;
      if (this.isInputFocused()) return;
      if (this.logArchiveModal && this.logArchiveModal.isOpen) return;
      if (!this.activeInteractTarget) return;

      e.preventDefault();
      this.triggerProximityInteraction(this.activeInteractTarget);
    };
    window.addEventListener('keydown', this._onWindowKeyDown);

    this.events.once('shutdown', () => {
      document.removeEventListener('focusin', this._onFocusIn);
      document.removeEventListener('focusout', this._onFocusOut);
      window.removeEventListener('keydown', this._onWindowKeyDown);
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      if (this.logArchiveModal) {
        this.logArchiveModal.close();
      }
    });

    this.input.on('pointerdown', (pointer) => {
      if (this.logArchiveModal && this.logArchiveModal.isOpen) return;
      if (pointer.y < window.innerHeight - 185) {
        this.targetPosition = { x: pointer.worldX, y: pointer.worldY };
      }
    });
  }

  /**
   * Add an invisible static physics collider box.
   */
  addColliderBox(cx, cy, width, height) {
    const zone = this.add.zone(cx, cy, width, height);
    this.physics.add.existing(zone, true);
    this.staticObstacles.add(zone);
    return zone;
  }

  /**
   * Register static Arcade Physics colliders for Armored Bulkheads, Holotable, Cryo-Bay, Airlock & Consoles.
   */
  buildCicColliders() {
    // 1. Perimeter Armored Bulkhead Walls & Chamfered Corners
    this.addColliderBox(400, 96, 1060, 40); // North Viewport Sill (blocks y < 116)
    this.addColliderBox(400, 662, 1060, 36); // South Aft Bulkhead (blocks y > 644)
    this.addColliderBox(-102, 380, 36, 580); // West Armored Bulkhead (blocks x < -84)
    this.addColliderBox(902, 380, 36, 580); // East Armored Bulkhead (blocks x > 884)

    // 4 Corner Armor Chamfer Blocks
    this.addColliderBox(-62, 138, 56, 56);
    this.addColliderBox(862, 138, 56, 56);
    this.addColliderBox(-62, 622, 56, 56);
    this.addColliderBox(862, 622, 56, 56);

    // 2. Central LOGOS Tactical Holotable Physical Base (400, 314)
    this.addColliderBox(400, 314, 96, 76);

    // 3. Port Cryo-Bay Stasis Pod Rack + Manifold (leaves 230px clear corridor to Gödel)
    this.addColliderBox(-22, 365, 106, 304);

    // 4. Starboard Dual-Stage Airlock Partition Bulkheads (walkable vestibule between y=282..418)
    this.addColliderBox(814, 266, 142, 22);
    this.addColliderBox(814, 434, 142, 22);
    this.addColliderBox(872, 350, 28, 150); // Sealed outer pressure blast door

    // 5. Starboard Fore & Aft Tactical Aux Consoles
    this.addColliderBox(822, 192, 86, 46);
    this.addColliderBox(822, 520, 86, 46);
  }

  /**
   * Pure-code 2D Military Starship Tactical CIC Blueprint
   */
  drawTacticalCicDeck() {
    const g = this.add.graphics();
    g.setDepth(1);

    // --- A. EXTERIOR DEEP SPACE STARFIELD & COLD NEBULA (VISIBLE BEYOND BOW VIEWPORT) ---
    const nebulaLayers = [
      { x: 240, y: -35, rx: 320, ry: 110, color: 0x0e2235, alpha: 0.28 },
      { x: 520, y: -55, rx: 360, ry: 125, color: 0x162d42, alpha: 0.22 },
      { x: 390, y: -15, rx: 240, ry: 80, color: 0x24465e, alpha: 0.14 },
      { x: 160, y: -70, rx: 180, ry: 65, color: 0x3b3129, alpha: 0.09 }
    ];
    nebulaLayers.forEach((n) => {
      g.fillStyle(n.color, n.alpha);
      g.fillEllipse(n.x, n.y, n.rx * 2, n.ry * 2);
    });

    // Crisp multi-magnitude starfield across exterior space
    for (let i = 0; i < 165; i++) {
      const sx = ((i * 353) % 2200) - 650;
      const sy = ((i * 193) % 1600) - 480;
      // Keep interior hull clean of background stars
      if (sx > -95 && sx < 895 && sy > 95 && sy < 655) continue;
      const bright = i % 7 === 0;
      g.fillStyle(bright ? 0xdcf0f9 : 0x8fb4c9, bright ? 0.55 : 0.22);
      g.fillCircle(sx, sy, bright ? 1.5 : 0.9);
    }

    // --- B. OUTER ARMORED HULL SHELL & CHAMFERED BULKHEADS ---
    const outerHull = [
      { x: -45, y: 74 },
      { x: 845, y: 74 },
      { x: 916, y: 145 },
      { x: 916, y: 605 },
      { x: 845, y: 676 },
      { x: -45, y: 676 },
      { x: -116, y: 605 },
      { x: -116, y: 145 }
    ];
    const innerDeck = [
      { x: -30, y: 114 },
      { x: 830, y: 114 },
      { x: 884, y: 168 },
      { x: 884, y: 592 },
      { x: 830, y: 644 },
      { x: -30, y: 644 },
      { x: -84, y: 592 },
      { x: -84, y: 168 }
    ];

    // Heavy armor wall mass
    g.fillStyle(0x0b121b, 1);
    g.beginPath();
    outerHull.forEach((p, idx) => (idx === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
    g.fillPath();
    g.lineStyle(2, 0x526b7c, 0.55);
    g.strokePath();

    // Main CIC interior deck plating
    g.fillStyle(0x060b12, 1);
    g.beginPath();
    innerDeck.forEach((p, idx) => (idx === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
    g.fillPath();

    // Structural Armor Ribs along North/South/East/West Bulkheads
    g.fillStyle(0x131f2e, 0.95);
    g.lineStyle(1, 0x628296, 0.32);
    for (let rx = -20; rx <= 820; rx += 70) {
      // South ribs
      g.fillRect(rx - 6, 646, 12, 26);
      g.strokeRect(rx - 6, 646, 12, 26);
      // North ribs outside viewport span
      if (rx < 65 || rx > 735) {
        g.fillRect(rx - 6, 78, 12, 34);
        g.strokeRect(rx - 6, 78, 12, 34);
      }
    }
    for (let ry = 185; ry <= 575; ry += 65) {
      // West ribs
      g.fillRect(-112, ry - 6, 26, 12);
      g.strokeRect(-112, ry - 6, 26, 12);
      // East ribs (skip outer airlock hatch center)
      if (ry < 290 || ry > 410) {
        g.fillRect(886, ry - 6, 26, 12);
        g.strokeRect(886, ry - 6, 26, 12);
      }
    }

    // Inner bulkhead double-hairline blueprint trim (cold cyan + subtle amber corners)
    g.lineStyle(1.2, 0x82a6ba, 0.38);
    g.beginPath();
    innerDeck.forEach((p, idx) => (idx === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
    g.closePath();
    g.strokePath();

    // Corner Amber Hazard Trim Lines
    g.lineStyle(1.5, 0xc88a4b, 0.45);
    g.lineBetween(-80, 172, -34, 118);
    g.lineBetween(834, 118, 880, 172);
    g.lineBetween(-80, 588, -34, 640);
    g.lineBetween(834, 640, 880, 588);

    // --- C. INDUSTRIAL METALLIC DECK SEAMS & FASTENER RIVETS ---
    g.lineStyle(1, 0x82a6ba, 0.055);
    for (let x = -40; x <= 840; x += 80) {
      g.lineBetween(x, 116, x, 642);
    }
    for (let y = 140; y <= 620; y += 80) {
      g.lineBetween(-82, y, 882, y);
    }

    // Subtle '+' structural deck fastener crosshairs at plate intersections
    g.lineStyle(1, 0x9ac2d6, 0.11);
    for (let x = 40; x <= 760; x += 160) {
      for (let y = 220; y <= 540; y += 160) {
        g.lineBetween(x - 3, y, x + 3, y);
        g.lineBetween(x, y - 3, x, y + 3);
      }
    }

    // --- D. RECESSED ILLUMINATED WALKWAY GUIDE CHANNELS ---
    g.lineStyle(1, 0xb8d8e8, 0.14);
    // Main fore-aft spine (Viewport <-> Holotable <-> Aft Boarding)
    g.lineBetween(375, 130, 375, 195);
    g.lineBetween(425, 130, 425, 195);
    g.lineBetween(375, 425, 375, 610);
    g.lineBetween(425, 425, 425, 610);
    // Lateral guide channels (Cryo-Bay <-> Holotable <-> Airlock-A)
    g.lineBetween(50, 335, 270, 335);
    g.lineBetween(50, 365, 270, 365);
    g.lineBetween(530, 335, 740, 335);
    g.lineBetween(530, 365, 740, 365);

    // --- E. FORWARD BOW OBSERVATION VIEWPORT (x: 75..725, y: 66..114) ---
    // Viewport glass bay opening into deep space
    g.fillStyle(0x0b1c2c, 0.42);
    g.fillRect(75, 72, 650, 40);
    g.lineStyle(1.5, 0xb8d8e8, 0.55);
    g.strokeRect(75, 72, 650, 40);

    // Diagonal glass sheen streaks
    g.lineStyle(1, 0xdcf0f9, 0.09);
    for (let vx = 110; vx <= 680; vx += 95) {
      g.lineBetween(vx, 74, vx - 22, 110);
      g.lineBetween(vx + 8, 74, vx - 14, 110);
    }

    // Heavy reinforced titanium mullions (5 window bays)
    g.fillStyle(0x0d1722, 1);
    g.lineStyle(1, 0x82a6ba, 0.48);
    [205, 335, 465, 595].forEach((mx) => {
      g.fillRect(mx - 5, 70, 10, 44);
      g.strokeRect(mx - 5, 70, 10, 44);
    });

    // Inner Viewport Instrument Sill & Telemetry Pips
    g.fillStyle(0x0d1622, 0.96);
    g.fillRect(75, 106, 650, 10);
    g.lineStyle(1, 0x82a6ba, 0.35);
    g.strokeRect(75, 106, 650, 10);
    for (let px = 95; px <= 705; px += 28) {
      g.fillStyle(px % 84 === 0 ? 0xc88a4b : 0xb8d8e8, 0.55);
      g.fillRect(px, 109, 6, 3);
    }

    // Command Helm Arc Inlay (Captain David's station)
    g.lineStyle(1, 0xdce4ec, 0.22);
    g.beginPath();
    g.arc(400, 310, 148, Phaser.Math.DegToRad(232), Phaser.Math.DegToRad(308));
    g.strokePath();

    // --- F. PORT CRYO-BAY (WEST WING: x: -74..36, y: 205..520) ---
    g.fillStyle(0x08101a, 0.92);
    g.fillRect(-76, 206, 110, 316);
    g.lineStyle(1, 0x6f95ab, 0.3);
    g.strokeRect(-76, 206, 110, 316);

    // 4 Rounded-Rectangle Hypersleep Cryo-Pods
    const podYs = [238, 298, 358, 418];
    podYs.forEach((py, idx) => {
      // Pod armored chassis
      g.fillStyle(0x0d1826, 1);
      g.lineStyle(1.2, 0x82a6ba, 0.5);
      g.fillRoundedRect(-66, py - 20, 88, 40, 7);
      g.strokeRoundedRect(-66, py - 20, 88, 40, 7);

      // Frosted sterile ice-blue stasis canopy
      g.fillStyle(0xb8d8e8, 0.12);
      g.lineStyle(1, 0xcfe8f3, 0.45);
      g.fillRoundedRect(-56, py - 13, 54, 26, 5);
      g.strokeRoundedRect(-56, py - 13, 54, 26, 5);

      // Biometric status bar
      g.fillStyle(idx === 3 ? 0xc88a4b : 0xb8d8e8, 0.78);
      g.fillRect(6, py - 10, 10, 4);
      g.fillStyle(0x82a6ba, 0.45);
      g.fillRect(6, py - 2, 10, 3);
      g.fillRect(6, py + 5, 10, 3);
    });

    // Cryo Life-Support Manifold Console at bottom of bay
    g.fillStyle(0x0e1a28, 1);
    g.lineStyle(1, 0x82a6ba, 0.45);
    g.fillRect(-66, 466, 88, 42);
    g.strokeRect(-66, 466, 88, 42);
    g.lineStyle(1, 0xb8d8e8, 0.4);
    g.lineBetween(-56, 487, 12, 487);

    // --- G. STARBOARD DUAL-STAGE AIRLOCK (EAST WING: x: 742..884, y: 255..445) ---
    // Chamber floor
    g.fillStyle(0x090f17, 0.96);
    g.fillRect(744, 260, 140, 180);

    // Diagonal Amber/Dark Caution Striping at inner threshold & outer hatch
    g.lineStyle(2, 0xc88a4b, 0.42);
    for (let sy = 282; sy <= 414; sy += 12) {
      g.lineBetween(744, sy, 756, sy - 8);
      g.lineBetween(852, sy, 864, sy - 8);
    }

    // Upper & Lower Heavy Airlock Bulkhead Partitions
    g.fillStyle(0x111c29, 1);
    g.lineStyle(1.4, 0x7fa3b8, 0.55);
    g.fillRect(744, 255, 140, 22);
    g.strokeRect(744, 255, 140, 22);
    g.fillRect(744, 423, 140, 22);
    g.strokeRect(744, 423, 140, 22);

    // Inner Sliding Door Track Guides (open threshold)
    g.lineStyle(1, 0xb8d8e8, 0.25);
    g.lineBetween(760, 277, 760, 423);
    g.fillStyle(0x82a6ba, 0.5);
    g.fillRect(756, 277, 8, 14);
    g.fillRect(756, 409, 8, 14);

    // Outer Interlocking Pressure Blast Door (Sealed)
    g.fillStyle(0x14202e, 1);
    g.lineStyle(1.5, 0xc88a4b, 0.65);
    g.fillRect(862, 277, 22, 146);
    g.strokeRect(862, 277, 22, 146);
    g.lineBetween(862, 350, 884, 350);

    // Starboard Fore & Aft Aux Tactical Consoles
    [192, 520].forEach((cy) => {
      g.fillStyle(0x0c1623, 1);
      g.lineStyle(1.2, 0x7fa3b8, 0.48);
      g.fillRoundedRect(780, cy - 22, 84, 44, 4);
      g.strokeRoundedRect(780, cy - 22, 84, 44, 4);
      g.fillStyle(0xb8d8e8, 0.22);
      g.fillRect(790, cy - 12, 46, 10);
      g.fillStyle(0xc88a4b, 0.55);
      g.fillRect(844, cy - 12, 10, 10);
    });

    // --- H. LOGICIAN STATION INLAYS (GÖDEL @ 255,295 | VON NEUMANN @ 545,325) ---
    g.lineStyle(1, 0xd4af37, 0.24);
    g.strokeCircle(255, 295, 38);
    g.strokeCircle(545, 325, 38);
    g.lineStyle(1, 0xd4af37, 0.1);
    g.strokeCircle(255, 295, 52);
    g.strokeCircle(545, 325, 52);

    // --- I. AFT BOARDING BLAST HATCH MARKINGS ---
    g.fillStyle(0x0f1926, 1);
    g.lineStyle(1, 0x7fa3b8, 0.42);
    g.fillRect(345, 636, 110, 12);
    g.strokeRect(345, 636, 110, 12);

    // --- J. MILITARY TECHNICAL STENCIL TYPOGRAPHY ---
    const stencil = {
      fontSize: '9px',
      fontFamily: 'JetBrains Mono, Share Tech Mono, monospace',
      color: '#567285',
      letterSpacing: 2
    };
    this.add
      .text(400, 124, 'BOW OBSERVATION VIEWPORT // HDG 000° DEEP SPACE', stencil)
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(400, 620, 'DECK-01 // CIC MAIN WALKWAY', stencil)
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(-22, 194, 'CRYO-BAY // STASIS', { ...stencil, color: '#6c8ea3' })
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(808, 243, 'AIRLOCK-A // 101.3 kPa', { ...stencil, color: '#a87948' })
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(822, 158, 'AUX-SENSORS', stencil)
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(822, 555, 'COMMS-RELAY', stencil)
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(255, 355, 'SECTOR α // AXIOMATICS', { ...stencil, fontSize: '8px', color: '#8f7834' })
      .setOrigin(0.5)
      .setDepth(2);
    this.add
      .text(545, 385, 'SECTOR β // AUTOMATA', { ...stencil, fontSize: '8px', color: '#8f7834' })
      .setOrigin(0.5)
      .setDepth(2);
  }

  /**
   * Floating [E] INTERACT holographic world prompt (clickable via mouse & touch)
   */
  createInteractPrompt() {
    this.interactBg = this.add.graphics();
    this.interactLabel = this.add
      .text(0, 0, '[E] INTERACT', {
        fontSize: '10px',
        fontFamily: 'JetBrains Mono, Share Tech Mono, monospace',
        color: '#dcf0f9',
        letterSpacing: 1
      })
      .setOrigin(0.5);

    this.interactHitArea = this.add
      .rectangle(0, 0, 180, 28, 0x000000, 0.001)
      .setInteractive({ useHandCursor: true });

    this.interactHitArea.on('pointerover', () => {
      this.interactPromptHover = true;
      this.interactPrompt.setScale(1.04);
    });
    this.interactHitArea.on('pointerout', () => {
      this.interactPromptHover = false;
      this.interactPrompt.setScale(1);
    });
    this.interactHitArea.on('pointerdown', (pointer, localX, localY, event) => {
      if (event) event.stopPropagation();
      this.targetPosition = null;
      if (this.activeInteractTarget) {
        this.triggerProximityInteraction(this.activeInteractTarget);
      }
    });

    this.interactPrompt = this.add.container(0, 0, [
      this.interactBg,
      this.interactLabel,
      this.interactHitArea
    ]);
    this.interactPrompt.setDepth(40);
    this.interactPrompt.setVisible(false);
  }

  updateInteractPromptVisual(x, y, labelText, hexColor, cssColor) {
    if (!this.interactPrompt) return;
    this.interactLabel.setText(labelText);
    this.interactLabel.setColor(cssColor);

    const bounds = this.interactLabel.getBounds();
    const padX = 10;
    const padY = 6;
    const w = bounds.width + padX * 2;
    const h = bounds.height + padY * 2;

    this.interactBg.clear();
    this.interactBg.fillStyle(this.interactPromptHover ? 0x0c1726 : 0x050910, 0.94);
    this.interactBg.lineStyle(this.interactPromptHover ? 1.6 : 1.2, hexColor, 0.95);
    this.interactBg.fillRoundedRect(-w / 2, -h / 2, w, h, 3);
    this.interactBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 3);

    if (this.interactHitArea) {
      this.interactHitArea.setSize(w + 10, h + 10);
      if (this.interactHitArea.input && this.interactHitArea.input.hitArea) {
        this.interactHitArea.input.hitArea.setTo(0, 0, w + 10, h + 10);
      }
    }

    this.interactPrompt.setPosition(x, y);
    this.interactPrompt.setVisible(true);
  }

  /**
   * Expanding holographic confirmation ring around an entity or holotable on interaction
   */
  flashHologramPulse(x, y, hexColor = 0xdcf0f9, baseRadius = 24) {
    const ring = this.add.circle(x, y, baseRadius, hexColor, 0.14);
    ring.setStrokeStyle(2, hexColor, 0.95);
    ring.setDepth(38);

    this.tweens.add({
      targets: ring,
      scaleX: 2.25,
      scaleY: 2.25,
      alpha: 0,
      duration: 460,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy()
    });
  }

  /**
   * Central Octagonal Tactical Holotable + Degree Scale Ring + LOGOS Archive Core
   */
  createCentralLogosHolotable(cx, cy) {
    const tableG = this.add.graphics();
    tableG.setDepth(5);

    // Outer recessed floor tactical ring & 36 precision azimuth ticks
    tableG.lineStyle(1, 0x82a6ba, 0.22);
    tableG.strokeCircle(cx, cy, 118);
    tableG.lineStyle(1, 0xb8d8e8, 0.12);
    tableG.strokeCircle(cx, cy, 92);

    for (let i = 0; i < 36; i++) {
      const rad = Phaser.Math.DegToRad(i * 10);
      const innerR = i % 3 === 0 ? 84 : 88;
      const outerR = 92;
      tableG.lineStyle(1, 0xb8d8e8, i % 9 === 0 ? 0.45 : 0.2);
      tableG.lineBetween(
        cx + Math.cos(rad) * innerR,
        cy + Math.sin(rad) * innerR * 0.82,
        cx + Math.cos(rad) * outerR,
        cy + Math.sin(rad) * outerR * 0.82
      );
    }

    // Physical Octagonal Armored Holotable Console Base
    const oct = [];
    const rx = 56;
    const ry = 44;
    for (let i = 0; i < 8; i++) {
      const a = Phaser.Math.DegToRad(i * 45 + 22.5);
      oct.push({ x: cx + Math.cos(a) * rx, y: cy + 6 + Math.sin(a) * ry });
    }

    tableG.fillStyle(0x0b1522, 0.98);
    tableG.beginPath();
    oct.forEach((p, idx) => (idx === 0 ? tableG.moveTo(p.x, p.y) : tableG.lineTo(p.x, p.y)));
    tableG.closePath();
    tableG.fillPath();

    tableG.lineStyle(1.8, 0x8fb4c9, 0.65);
    tableG.strokePath();

    // Inner glowing emitter well
    tableG.fillStyle(0xb8d8e8, 0.1);
    tableG.fillEllipse(cx, cy + 4, 76, 54);
    tableG.lineStyle(1, 0xdcf0f9, 0.48);
    tableG.strokeEllipse(cx, cy + 4, 76, 54);

    // Volumetric projection cone
    tableG.fillStyle(0xb8d8e8, 0.05);
    tableG.fillTriangle(cx - 46, cy + 4, cx + 46, cy + 4, cx, cy - 95);

    // Dynamic rotating radar sweep & orbital rings
    this.orreryRings = this.add.graphics();
    this.orreryRings.setDepth(21);

    // Floating Interactive LOGOS Monolith
    this.holoCore = this.add.rectangle(cx, cy - 34, 128, 72, 0x070d16, 0.9);
    this.holoCore.setStrokeStyle(1, 0xb8d8e8, 0.72);
    this.holoCore.setDepth(22);
    this.holoCore.setInteractive({ useHandCursor: true });
    this.holoCore.on('pointerover', () => {
      this.holoCore.setStrokeStyle(1.5, 0xdcf0f9, 1);
    });
    this.holoCore.on('pointerout', () => {
      this.holoCore.setStrokeStyle(1, 0xb8d8e8, 0.72);
    });
    this.holoCore.on('pointerdown', (pointer, localX, localY, event) => {
      if (event) event.stopPropagation();
      this.targetPosition = null;
      this.flashHologramPulse(cx, cy - 10, 0xdcf0f9, 44);
      if (this.logArchiveModal) this.logArchiveModal.open();
    });

    this.holoText = this.add
      .text(cx, cy - 34, 'LOGOS HOLOTABLE\n40 OBSERVATION LOGS\n\nCREW: 1  |  AI: 0', {
        fontSize: '8.5px',
        fontFamily: 'JetBrains Mono, Share Tech Mono, monospace',
        align: 'center',
        color: '#dcf0f9',
        lineSpacing: 3
      })
      .setOrigin(0.5)
      .setDepth(23);

    // Also make the octagonal holotable base clickable for touch & mouse ease
    const holoBaseHit = this.add
      .ellipse(cx, cy + 4, 114, 88, 0x000000, 0.001)
      .setDepth(19)
      .setInteractive({ useHandCursor: true });
    holoBaseHit.on('pointerdown', (pointer, localX, localY, event) => {
      if (event) event.stopPropagation();
      this.targetPosition = null;
      this.flashHologramPulse(cx, cy - 10, 0xdcf0f9, 44);
      if (this.logArchiveModal) this.logArchiveModal.open();
    });
  }

  buildEntityContainer(x, y, { name, type = 'HUMAN', uniform = null, isSelf = false }) {
    const visual = resolveEntityVisuals({ name, uniform, type });
    this.entityVisualCache[name] = visual;

    const baseRing = this.add.circle(0, 14, 15, visual.hex, 0.08);
    baseRing.setStrokeStyle(1, visual.hex, isSelf ? 0.75 : 0.48);
    baseRing.setScale(1, 0.48);

    const portraitSize = visual.kind === 'godel' || visual.kind === 'neumann' ? 46 : 42;
    const sprite = this.add.image(0, -4, visual.textureKey);
    sprite.setDisplaySize(portraitSize, portraitSize);
    const basePortraitScale = sprite.scaleX;

    let displayTag = name;
    if (visual.kind === 'captain') {
      displayTag = `[CAPTAIN] ${name.replace(/^Captain\s+/i, '')}`;
    } else if (visual.kind === 'godel') {
      displayTag = 'KURT GÖDEL // LOGICIAN';
    } else if (visual.kind === 'neumann') {
      displayTag = 'J. VON NEUMANN // AUTOMATA';
    } else if (visual.kind === 'external_agent') {
      displayTag = `[AGENT] ${name}`;
    }

    const label = this.add
      .text(0, -34, displayTag, {
        fontSize: '10px',
        fontFamily: 'JetBrains Mono, Share Tech Mono, monospace',
        color: visual.primary,
        backgroundColor: 'rgba(4, 7, 11, 0.76)',
        padding: { x: 5, y: 2 }
      })
      .setOrigin(0.5);

    const container = this.add.container(x, y, [baseRing, sprite, label]);
    container.setDepth(20 + y * 0.01);
    container.targetX = x;
    container.targetY = y;
    container.entityName = name;
    container.entityType = type;
    container.uniform = uniform;
    container.visual = visual;
    container.portraitSprite = sprite;
    container.basePortraitScale = basePortraitScale;
    container.baseRing = baseRing;
    container.nameLabel = label;

    // Make Captain David, Kurt Gödel, and John von Neumann directly clickable via mouse or touch
    if (!isSelf && (visual.kind === 'captain' || visual.kind === 'godel' || visual.kind === 'neumann')) {
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerover', () => {
        sprite.setScale(basePortraitScale * 1.08);
      });
      sprite.on('pointerout', () => {
        sprite.setScale(basePortraitScale);
      });
      sprite.on('pointerdown', (pointer, localX, localY, event) => {
        if (event) event.stopPropagation();
        this.targetPosition = null;
        const shortTitle =
          visual.kind === 'godel'
            ? 'KURT GÖDEL'
            : visual.kind === 'neumann'
            ? 'VON NEUMANN'
            : 'CAPTAIN DAVID';
        this.triggerProximityInteraction({
          type: 'AGENT',
          id: container.entityId || '',
          entity: container,
          shortTitle,
          x: container.x,
          y: container.y,
          hex: visual.hex,
          color: visual.primary
        });
      });
    }

    return container;
  }

  addOrUpdateOtherEntity(id, data) {
    if (!data || (this.socket && id === this.socket.id)) return;

    if (this.otherEntities[id]) {
      const existing = this.otherEntities[id];
      existing.targetX = data.x;
      existing.targetY = data.y;
      if (data.uniform && data.uniform !== existing.uniform) {
        existing.destroy();
        delete this.otherEntities[id];
      } else {
        return;
      }
    }

    const container = this.buildEntityContainer(data.x, data.y, {
      name: data.name || 'Officer',
      type: data.type || 'HUMAN',
      uniform: data.uniform || null,
      isSelf: false
    });
    container.entityId = id;
    this.otherEntities[id] = container;
  }

  isInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  resolveSectorName(x, y) {
    if (x < 90 && y > 200 && y < 525) return 'CRYO-BAY // STASIS';
    if (x > 720 && y > 255 && y < 445) return 'AIRLOCK-A // DECOMP';
    if (y < 205) return 'BOW OBSERVATION HELM';
    if (Phaser.Math.Distance.Between(x, y, this.holotablePos.x, this.holotablePos.y) < 120) {
      return 'CENTRAL LOGOS HOLOTABLE';
    }
    if (Phaser.Math.Distance.Between(x, y, 255, 295) < 85) return 'SECTOR α // AXIOMATICS';
    if (Phaser.Math.Distance.Between(x, y, 545, 325) < 85) return 'SECTOR β // AUTOMATA';
    return 'DECK-01 // CIC BRIDGE';
  }

  /**
   * Evaluate Gather.town spatial proximity targets, render resonance rings, and update [E] prompt.
   */
  updateSpatialProximity() {
    if (!this.proximityGraphics || !this.player) return;
    this.proximityGraphics.clear();

    const px = this.player.x;
    const py = this.player.y;
    const modalOpen = Boolean(this.logArchiveModal && this.logArchiveModal.isOpen);

    if (this.spatialAudio) {
      this.spatialAudio.updatePositions(px, py, this.otherEntities);
    }

    const candidates = [];

    // 1. Check Central LOGOS Holotable proximity
    const dHolo = Phaser.Math.Distance.Between(px, py, this.holotablePos.x, this.holotablePos.y);
    if (dHolo <= 124) {
      candidates.push({
        type: 'HOLOTABLE',
        id: 'logos_holotable',
        x: this.holotablePos.x,
        y: this.holotablePos.y,
        promptY: this.holotablePos.y - 84,
        label: '[E] ACCESS LOGOS ARCHIVE',
        hudTag: `LOGOS CORE (${Math.round(dHolo)}u)`,
        hex: 0xdcf0f9,
        color: '#dcf0f9',
        radius: 66,
        dist: dHolo
      });
    }

    // 2. Check all remote entities (AI Logicians, Captain David, and Human Crew)
    Object.entries(this.otherEntities).forEach(([id, entity]) => {
      if (!entity || !entity.active) return;
      const dist = Phaser.Math.Distance.Between(px, py, entity.x, entity.y);
      const v = entity.visual || resolveEntityVisuals({ name: entity.entityName });

      if (entity.entityType === 'AGENT' || v.kind !== 'officer') {
        if (dist <= 112 && (v.kind === 'godel' || v.kind === 'neumann' || v.kind === 'captain')) {
          const shortTitle =
            v.kind === 'godel'
              ? 'KURT GÖDEL'
              : v.kind === 'neumann'
              ? 'VON NEUMANN'
              : 'CAPTAIN DAVID';
          candidates.push({
            type: 'AGENT',
            id,
            entity,
            shortTitle,
            x: entity.x,
            y: entity.y,
            promptY: entity.y - 54,
            label: `[E] INTERACT // ${shortTitle}`,
            hudTag: `${shortTitle} (${Math.round(dist)}u)`,
            hex: v.hex,
            color: v.primary,
            radius: 30,
            dist
          });
        } else if (dist <= 145) {
          // Subtle spatial tether for visiting autonomous external agents
          const alpha = Phaser.Math.Clamp(1 - dist / 145, 0.15, 0.55);
          this.proximityGraphics.lineStyle(1, v.hex, alpha * 0.65);
          this.proximityGraphics.lineBetween(px, py + 12, entity.x, entity.y + 12);
          this.proximityGraphics.strokeEllipse(entity.x, entity.y + 14, 42, 20);
        }
      } else if (dist <= 145) {
        // Subtle Gather.town spatial audio / comms tether for nearby human crew
        const alpha = Phaser.Math.Clamp(1 - dist / 145, 0.15, 0.55);
        this.proximityGraphics.lineStyle(1, v.hex, alpha * 0.65);
        this.proximityGraphics.lineBetween(px, py + 12, entity.x, entity.y + 12);
        this.proximityGraphics.strokeEllipse(entity.x, entity.y + 14, 42, 20);
      }
    });

    candidates.sort((a, b) => a.dist - b.dist);
    const best = candidates[0] || null;
    this.activeInteractTarget = best;

    if (!best || modalOpen) {
      if (this.interactPrompt) this.interactPrompt.setVisible(false);
      if (this.proxText) this.proxText.setText(best ? best.hudTag : 'STANDBY');
      return;
    }

    // Render pulsing Gather.town Proximity Ring + Quantum Tether Line
    const pulse = 0.55 + Math.sin(this.hologramGlow * 2.4) * 0.22;
    this.proximityGraphics.lineStyle(1.3, best.hex, pulse);
    this.proximityGraphics.strokeEllipse(px, py + 14, 42, 20);
    this.proximityGraphics.strokeEllipse(best.x, best.y + (best.type === 'HOLOTABLE' ? 4 : 14), best.radius * 2, best.radius * 0.95);

    this.proximityGraphics.lineStyle(1, best.hex, 0.35);
    this.proximityGraphics.lineBetween(px, py + 12, best.x, best.y + (best.type === 'HOLOTABLE' ? 4 : 12));

    const floatOffset = Math.sin(this.hologramGlow * 2.2) * 2.5;
    this.updateInteractPromptVisual(best.x, best.promptY + floatOffset, best.label, best.hex, best.color);

    if (this.proxText) {
      this.proxText.setText(best.hudTag);
    }
  }

  triggerProximityInteraction(targetOverride = null) {
    const target = targetOverride || this.activeInteractTarget;
    if (!target) return;

    if (target.type === 'HOLOTABLE') {
      this.flashHologramPulse(this.holotablePos.x, this.holotablePos.y - 10, 0xdcf0f9, 44);
      if (this.logArchiveModal) this.logArchiveModal.open();
      return;
    }

    if (target.type === 'AGENT' && target.entity) {
      const visual = target.entity.visual || resolveEntityVisuals({ name: target.entity.entityName });

      // 1. Immediate visual confirmation pulse around the AI character
      this.flashHologramPulse(target.entity.x, target.entity.y - 4, visual.hex, 24);
      if (target.entity.portraitSprite) {
        const baseScale = target.entity.basePortraitScale || target.entity.portraitSprite.scaleX;
        this.tweens.add({
          targets: target.entity.portraitSprite,
          scaleX: baseScale * 1.15,
          scaleY: baseScale * 1.15,
          duration: 140,
          yoyo: true,
          ease: 'Quad.easeOut',
          onComplete: () => {
            if (target.entity && target.entity.portraitSprite) {
              target.entity.portraitSprite.setScale(baseScale);
            }
          }
        });
      }

      // 2. Notify server for proximity greeting
      if (this.socket && this.socket.connected) {
        this.socket.emit('proximityInteract', {
          targetId: target.id || target.entity.entityId || '',
          targetName: target.entity.entityName
        });
      }

      // 3. Auto-expand chat panel if minimized
      const chatWrapper = document.getElementById('starship-chat-ui');
      const collapseBtn = document.getElementById('prom-chat-collapse-btn');
      if (chatWrapper && chatWrapper.classList.contains('is-collapsed')) {
        chatWrapper.classList.remove('is-collapsed');
        if (collapseBtn) collapseBtn.textContent = '[ MINIMIZE ]';
      }

      // 4. Focus chat input & pre-fill direct addressing prefix
      const chatInput = document.getElementById('prom-chat-input');
      if (chatInput) {
        const prefix =
          visual.kind === 'godel'
            ? 'Gödel, '
            : visual.kind === 'neumann'
            ? 'Von Neumann, '
            : 'Captain David, ';

        const existingVal = chatInput.value.trim();
        const isOnlyOldPrefix = /^(Captain David|Gödel|Von Neumann),\s*$/i.test(existingVal);
        if (!existingVal || isOnlyOldPrefix) {
          chatInput.value = prefix;
        }

        chatInput.placeholder = `Direct channel → ${target.shortTitle || visual.roleTag}...`;
        chatInput.style.borderColor = visual.border;
        chatInput.style.boxShadow = `0 0 12px ${visual.glow}`;
        setTimeout(() => {
          chatInput.focus();
          const len = chatInput.value.length;
          chatInput.setSelectionRange(len, len);
        }, 20);
        setTimeout(() => {
          chatInput.style.borderColor = '';
          chatInput.style.boxShadow = '';
        }, 1200);
      }
    }
  }

  update(time, delta = 16.6) {
    if (!this.player) return;

    // Smoothly interpolate all remote entities (players, Captain David, Gödel & Von Neumann)
    const smoothT = 1 - Math.exp(-0.0095 * delta);
    Object.values(this.otherEntities).forEach((entity) => {
      if (!entity || typeof entity.targetX !== 'number' || typeof entity.targetY !== 'number') return;
      const dx = entity.targetX - entity.x;
      const dy = entity.targetY - entity.y;
      if (Math.hypot(dx, dy) > 0.4) {
        entity.x += dx * smoothT;
        entity.y += dy * smoothT;
        entity.setDepth(20 + entity.y * 0.01);
      } else if (dx !== 0 || dy !== 0) {
        entity.x = entity.targetX;
        entity.y = entity.targetY;
        entity.setDepth(20 + entity.y * 0.01);
      }
    });

    const { x: hx, y: hy } = this.holotablePos;

    // Animate Central LOGOS Holotable sweep & subtle hologram hover
    this.hologramGlow += 0.02;
    if (this.holoCore && this.holoText) {
      const hoverY = hy - 34 + Math.sin(this.hologramGlow) * 3;
      this.holoCore.y = hoverY;
      this.holoText.y = hoverY;
    }

    if (this.orreryRings) {
      this.orreryRings.clear();
      // Low-brightness tactical radar sweep on holotable surface
      const sweepAngle = this.hologramGlow * 0.85;
      this.orreryRings.lineStyle(1, 0xb8d8e8, 0.24);
      this.orreryRings.lineBetween(
        hx,
        hy + 4,
        hx + Math.cos(sweepAngle) * 76,
        hy + 4 + Math.sin(sweepAngle) * 52
      );

      this.orreryRings.lineStyle(1, 0xb8d8e8, 0.22);
      this.orreryRings.beginPath();
      this.orreryRings.arc(hx, hy - 34, 68, this.hologramGlow * 0.65, this.hologramGlow * 0.65 + Math.PI * 1.2);
      this.orreryRings.strokePath();

      this.orreryRings.lineStyle(1, 0xd4af37, 0.2);
      this.orreryRings.beginPath();
      this.orreryRings.arc(hx, hy - 34, 78, -this.hologramGlow * 0.45, -this.hologramGlow * 0.45 + Math.PI * 0.9);
      this.orreryRings.strokePath();
    }

    // Update player Y-sort depth & HUD telemetry
    this.player.setDepth(20 + this.player.y * 0.01);
    const px = Math.round(this.player.x);
    const py = Math.round(this.player.y);
    if (this.coordText) {
      this.coordText.setText(`[${px}, ${py}]`);
    }
    if (this.sectorText) {
      this.sectorText.setText(this.resolveSectorName(px, py));
    }

    const typingOrModalOpen = this.isInputFocused() || (this.logArchiveModal && this.logArchiveModal.isOpen);

    // Update Gather.town proximity rings (keyboard [E] is handled via window keydown listener)
    this.updateSpatialProximity();

    const speed = 205;
    let vx = 0;
    let vy = 0;

    if (!typingOrModalOpen) {
      if (this.cursors.left.isDown || this.wasd.left.isDown) vx = -speed;
      else if (this.cursors.right.isDown || this.wasd.right.isDown) vx = speed;

      if (this.cursors.up.isDown || this.wasd.up.isDown) vy = -speed;
      else if (this.cursors.down.isDown || this.wasd.down.isDown) vy = speed;
    }

    if (vx !== 0 && vy !== 0) {
      vx *= Math.SQRT1_2;
      vy *= Math.SQRT1_2;
    }

    let isMovingNow = false;
    if (vx !== 0 || vy !== 0) {
      this.targetPosition = null;
      this.player.body.setVelocity(vx, vy);
      this.broadcastPosition(false);
      isMovingNow = true;
    } else if (!typingOrModalOpen && this.targetPosition) {
      const distance = Phaser.Math.Distance.Between(
        this.player.x,
        this.player.y,
        this.targetPosition.x,
        this.targetPosition.y
      );

      if (distance > 6) {
        this.physics.moveTo(this.player, this.targetPosition.x, this.targetPosition.y, speed);
        this.broadcastPosition(false);
        isMovingNow = true;
      } else {
        this.player.body.setVelocity(0, 0);
        this.targetPosition = null;
      }
    } else {
      this.player.body.setVelocity(0, 0);
    }

    if (!isMovingNow && this.wasMovingLastFrame) {
      this.broadcastPosition(true);
    }
    this.wasMovingLastFrame = isMovingNow;
  }

  broadcastPosition(stopped = false) {
    if (!this.socket || !this.socket.connected || !this.player) return;
    const now = performance.now();
    if (!stopped && now - this.lastMoveEmitAt < 45) return;
    this.lastMoveEmitAt = now;

    this.socket.emit('move', {
      x: Math.round(this.player.x * 10) / 10,
      y: Math.round(this.player.y * 10) / 10,
      stopped
    });
  }

  updateHologramCount() {
    let humanCount = 1;
    let agentCount = 0;

    Object.values(this.otherEntities).forEach((entity) => {
      const v = entity.visual;
      if (entity.entityType === 'AGENT' || (v && v.kind !== 'officer')) {
        agentCount++;
      } else {
        humanCount++;
      }
    });

    if (this.holoText) {
      this.holoText.setText(
        `LOGOS HOLOTABLE\n40 OBSERVATION LOGS\n\nCREW: ${humanCount}  |  AI: ${agentCount}`
      );
    }
    if (this.crewText) {
      this.crewText.setText(`${humanCount} CREW · ${agentCount} AI`);
    }
  }

  showSpeechBubble(targetContainer, text, visualOverride = null) {
    if (targetContainer.bubble) {
      targetContainer.bubble.destroy();
      targetContainer.bubble = null;
    }

    const visual = visualOverride || targetContainer.visual || resolveEntityVisuals({ name: targetContainer.entityName });
    const displayText = text.length > 135 ? `${text.slice(0, 132)}...` : text;
    const bubblePadding = 9;

    const bubbleText = this.add
      .text(0, 0, displayText, {
        fontSize: '11px',
        fontFamily: 'JetBrains Mono, Share Tech Mono, monospace',
        color: visual.primary,
        align: 'center',
        lineSpacing: 2,
        wordWrap: { width: 225, useAdvancedWrap: true }
      })
      .setOrigin(0.5);

    const bounds = bubbleText.getBounds();
    const centerY = -48 - bounds.height / 2 - bubblePadding;
    bubbleText.setY(centerY);

    const bubbleBg = this.add.graphics();
    bubbleBg.fillStyle(0x060a11, 0.94);
    bubbleBg.lineStyle(1.2, visual.hex, 0.88);

    const rectX = -bounds.width / 2 - bubblePadding;
    const rectY = centerY - bounds.height / 2 - bubblePadding;
    const rectW = bounds.width + bubblePadding * 2;
    const rectH = bounds.height + bubblePadding * 2;

    bubbleBg.fillRoundedRect(rectX, rectY, rectW, rectH, 3);
    bubbleBg.strokeRoundedRect(rectX, rectY, rectW, rectH, 3);

    bubbleBg.lineStyle(1, visual.hex, 0.65);
    bubbleBg.lineBetween(0, rectY + rectH, 0, rectY + rectH + 5);

    const bubbleContainer = this.add.container(0, 0, [bubbleBg, bubbleText]);
    targetContainer.add(bubbleContainer);
    targetContainer.bubble = bubbleContainer;

    this.time.delayedCall(7500, () => {
      if (bubbleContainer && bubbleContainer.active) {
        bubbleContainer.destroy();
        if (targetContainer.bubble === bubbleContainer) {
          targetContainer.bubble = null;
        }
      }
    });
  }

  createHUD() {
    const oldHud = document.getElementById('starship-hud');
    if (oldHud) oldHud.remove();

    const uniformPreset = UNIFORMS_BY_ID[this.officerUniform] || UNIFORMS_BY_ID.science_ice;

    const hudContainer = document.createElement('div');
    hudContainer.id = 'starship-hud';

    const telemetryBox = document.createElement('div');
    telemetryBox.className = 'prom-panel prom-hud-box';
    telemetryBox.innerHTML = `
      <div class="prom-hud-header">
        <span>BSV BLUESTAR-01 // CIC</span>
        <span style="color:${uniformPreset.primary};">● ONLINE</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">SECTOR</span>
        <span id="hud-sector-val">DECK-01 // CIC BRIDGE</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">COORDS</span>
        <span id="hud-coord-val">[400, 470]</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">ROSTER</span>
        <span id="hud-crew-val">1 CREW · 0 AI</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">PROXIMITY</span>
        <span id="hud-prox-val" style="color:var(--ice-bright);">STANDBY</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">UNIFORM</span>
        <span style="color:${uniformPreset.primary};">${uniformPreset.title.toUpperCase()}</span>
      </div>
    `;

    const actionRow = document.createElement('div');
    actionRow.className = 'prom-hud-actions';

    const logsBtn = document.createElement('button');
    logsBtn.className = 'prom-btn';
    logsBtn.textContent = 'LOGOS ARCHIVE [40]';
    logsBtn.addEventListener('click', () => {
      if (this.logArchiveModal) this.logArchiveModal.open();
    });

    const recallBtn = document.createElement('button');
    recallBtn.className = 'prom-btn';
    recallBtn.textContent = 'RECALL';
    recallBtn.addEventListener('click', () => {
      if (this.player) {
        this.player.setPosition(this.spawnPos.x, this.spawnPos.y);
        this.targetPosition = null;
        if (this.player.body) this.player.body.setVelocity(0, 0);
        this.broadcastPosition();
        this.appendChatMessage('SYSTEM', 'Coordinates recalibrated to Deck-01 CIC main walkway.');
      }
    });

    const suitBtn = document.createElement('button');
    suitBtn.className = 'prom-btn prom-btn--amber';
    suitBtn.textContent = 'SUIT';
    suitBtn.title = 'Return to Boarding Terminal to switch Starship Uniform';
    suitBtn.addEventListener('click', () => {
      this.scene.start('AuthScene');
    });

    actionRow.appendChild(logsBtn);
    actionRow.appendChild(recallBtn);
    actionRow.appendChild(suitBtn);

    hudContainer.appendChild(telemetryBox);
    hudContainer.appendChild(actionRow);
    document.body.appendChild(hudContainer);

    const coordEl = document.getElementById('hud-coord-val');
    const sectorEl = document.getElementById('hud-sector-val');
    const crewEl = document.getElementById('hud-crew-val');
    const proxEl = document.getElementById('hud-prox-val');

    this.coordText = { setText: (txt) => { if (coordEl) coordEl.textContent = txt; } };
    this.sectorText = { setText: (txt) => { if (sectorEl) sectorEl.textContent = txt; } };
    this.crewText = { setText: (txt) => { if (crewEl) crewEl.textContent = txt; } };
    this.proxText = { setText: (txt) => { if (proxEl) proxEl.textContent = txt; } };
  }

  createChatUI() {
    const oldChat = document.getElementById('starship-chat-ui');
    if (oldChat) oldChat.remove();

    const wrapper = document.createElement('div');
    wrapper.id = 'starship-chat-ui';
    wrapper.className = 'prom-panel';

    wrapper.innerHTML = `
      <div class="prom-chat-header">
        <span>BLUESTAR-01 COMMS // CIC RELAY</span>
        <button type="button" id="prom-chat-collapse-btn" class="prom-chat-toggle">[ MINIMIZE ]</button>
      </div>
      <div id="chat-log-box"></div>
      <form id="prom-chat-form" class="prom-chat-input-row">
        <input
          id="prom-chat-input"
          class="prom-chat-input"
          type="text"
          autocomplete="off"
          placeholder="Transmit to Captain David, Gödel, or Von Neumann..."
        />
        <button type="submit" class="prom-btn">TRANSMIT</button>
      </form>
    `;

    document.body.appendChild(wrapper);

    const collapseBtn = document.getElementById('prom-chat-collapse-btn');
    collapseBtn.addEventListener('click', () => {
      const collapsed = wrapper.classList.toggle('is-collapsed');
      collapseBtn.textContent = collapsed ? '[ EXPAND ]' : '[ MINIMIZE ]';
    });

    const form = document.getElementById('prom-chat-form');
    const input = document.getElementById('prom-chat-input');

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (val !== '' && this.socket && this.socket.connected) {
        this.socket.emit('chatMessage', val);
        input.value = '';
      }
    });
  }

  appendChatMessage(sender, msg, visualOverride = null) {
    const logBox = document.getElementById('chat-log-box');
    if (!logBox) return;

    const visual =
      visualOverride ||
      this.entityVisualCache[sender] ||
      resolveEntityVisuals({ name: sender, uniform: sender === this.officerName ? this.officerUniform : null });

    const now = new Date();
    const timeStr = now.toTimeString().slice(0, 8);

    const row = document.createElement('div');
    row.className = 'prom-chat-row';
    row.style.borderLeftColor = visual.border;

    const avatarWrap = document.createElement('div');
    avatarWrap.className = 'prom-chat-avatar';
    avatarWrap.innerHTML = createHologramAvatarHtml(visual, 26);

    const contentWrap = document.createElement('div');
    contentWrap.className = 'prom-chat-content';

    const metaLine = document.createElement('div');
    metaLine.className = 'prom-chat-meta';

    const nameSpan = document.createElement('strong');
    nameSpan.style.color = visual.primary;
    nameSpan.textContent = sender;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'prom-chat-time';
    timeSpan.textContent = timeStr;

    metaLine.appendChild(nameSpan);
    metaLine.appendChild(timeSpan);

    const bodyLine = document.createElement('div');
    bodyLine.style.color = visual.kind === 'system' ? '#8aa2b4' : visual.primary;
    bodyLine.textContent = msg;

    contentWrap.appendChild(metaLine);
    contentWrap.appendChild(bodyLine);

    row.appendChild(avatarWrap);
    row.appendChild(contentWrap);

    logBox.appendChild(row);
    logBox.scrollTop = logBox.scrollHeight;
  }
}
