import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { io } from 'socket.io-client';

import LogArchiveModal from '../components/LogArchiveModal.js';
import SpatialAudio from '../components/SpatialAudio.js';
import {
  UNIFORMS_BY_ID,
  resolveEntityVisuals,
  createHologramAvatarHtml
} from '../utils/hologramAvatars.js';
import {
  serverToWorld,
  worldToServer,
  createBridgeEnvironmentMap,
  buildCicBridge3D,
  resolveDeckCollisions
} from './bridge3d/BridgeEnvironment3D.js';
import {
  createEntity3D,
  updateEntity3D,
  triggerEntityFlash
} from './bridge3d/BridgeEntities3D.js';

export default class StarshipBridge3D {
  constructor({ container, userProfile, onReturnToAuth }) {
    this.container = container;
    this.onReturnToAuth = onReturnToAuth;

    this.officerName =
      (userProfile && userProfile.displayName) ||
      localStorage.getItem('bluestar_officer_name') ||
      `Officer_${Math.floor(1000 + Math.random() * 9000)}`;
    const savedUniform =
      (userProfile && userProfile.uniform) ||
      localStorage.getItem('bluestar_officer_uniform') ||
      'science_ice';
    this.officerUniform = UNIFORMS_BY_ID[savedUniform] ? savedUniform : 'science_ice';

    localStorage.setItem('bluestar_officer_name', this.officerName);
    localStorage.setItem('bluestar_officer_uniform', this.officerUniform);

    this.serverUrl =
      import.meta.env.VITE_SERVER_URL ||
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:3000'
        : 'https://bluestar-online-server.onrender.com');

    this.spawnServerPos = { x: 400, y: 470 };
    this.holotableServerPos = { x: 400, y: 310 };

    // Three.js Core
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.composer = null;
    this.bloomPass = null;
    this.envMapRT = null;
    this.bridgeEnv = null;
    this.interactiveMeshes = [];
    this.raycaster = new THREE.Raycaster();

    // Camera Orbit State (unobstructed naval bridge vista)
    this.camYaw = 0;
    this.camPitch = 0.43;
    this.camDist = 11.2;
    this.camFocus = new THREE.Vector3(0, 1.5, 8.0);

    // Entities & Spatial State
    this.playerState = null;
    this.otherEntities = {}; // socketId -> entityState
    this.entityVisualCache = {};
    this.moveTarget3D = null;
    this.shockwaves = [];
    this.activeInteractTarget = null;
    this.lastMoveEmitAt = 0;
    this.wasMovingLastFrame = false;

    // Input State
    this.keysDown = new Set();
    this.pointerDrag = { active: false, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: 0 };
    this.pinchStartDist = null;

    // Subsystems & DOM Overlays
    this.socket = null;
    this.spatialAudio = null;
    this.logArchiveModal = null;
    this.overlayEl = null;
    this.holoLabelEl = null;
    this.interactPromptEl = null;

    this.disposed = false;
    this.rafId = null;
    this.clock = new THREE.Clock();
  }

  mount() {
    this.initRendererAndOptics();
    this.initOverlayDOM();
    this.initBridgeWorld();
    this.initProximity3DIndicators();

    this.logArchiveModal = new LogArchiveModal(this.serverUrl);
    this.createChatUI();
    this.createHUD();
    this.bindInputs();
    this.connectSocket();

    this.clock.start();
    this.animate();
  }

  initRendererAndOptics() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03060b);
    this.scene.fog = new THREE.FogExp2(0x03060b, 0.0135);

    this.envMapRT = createBridgeEnvironmentMap(this.renderer);
    this.scene.environment = this.envMapRT.texture;

    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.2, 260);

    // Post-processing: RenderPass -> UnrealBloomPass -> OutputPass (ACESFilmic + sRGB)
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.52, 0.44, 0.74);
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);
  }

  initOverlayDOM() {
    const oldOverlay = document.getElementById('bridge-3d-overlay');
    if (oldOverlay) oldOverlay.remove();

    const overlay = document.createElement('div');
    overlay.id = 'bridge-3d-overlay';
    document.body.appendChild(overlay);
    this.overlayEl = overlay;

    // Central LOGOS Holotable projected label
    const holoLabel = document.createElement('div');
    holoLabel.className = 'b3d-holo-label';
    holoLabel.innerHTML = 'LOGOS HOLOTABLE<br/>40 OBSERVATION LOGS<br/><span id="b3d-holo-counts" style="color:#8fb8cf;font-size:8px;">CREW: 1 | AI: 0</span>';
    holoLabel.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerInteraction({ type: 'HOLOTABLE' });
    });
    overlay.appendChild(holoLabel);
    this.holoLabelEl = holoLabel;

    // Port & Starboard Watertight Bulkhead Doorway Header Labels
    this.portDoorTagEl = document.createElement('div');
    this.portDoorTagEl.className = 'b3d-tag is-clickable';
    this.portDoorTagEl.style.color = '#fbbf24';
    this.portDoorTagEl.textContent = 'WTB-PORT // CRYO-BAY [SEALED]';
    this.portDoorTagEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerInteraction({ type: 'DOOR', doorId: 'door_port_cryo' });
    });
    overlay.appendChild(this.portDoorTagEl);

    this.stbdDoorTagEl = document.createElement('div');
    this.stbdDoorTagEl.className = 'b3d-tag is-clickable';
    this.stbdDoorTagEl.style.color = '#fbbf24';
    this.stbdDoorTagEl.textContent = 'WTB-STBD // AIRLOCK & ARCHIVE [SEALED]';
    this.stbdDoorTagEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerInteraction({ type: 'DOOR', doorId: 'door_stbd_airlock' });
    });
    overlay.appendChild(this.stbdDoorTagEl);

    // Floating [E] INTERACT prompt (clickable on desktop & mobile)
    const promptEl = document.createElement('div');
    promptEl.className = 'b3d-interact-prompt';
    promptEl.style.display = 'none';
    promptEl.textContent = '[E] INTERACT';
    promptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeInteractTarget) {
        this.triggerInteraction(this.activeInteractTarget);
      }
    });
    overlay.appendChild(promptEl);
    this.interactPromptEl = promptEl;
  }

  initBridgeWorld() {
    this.bridgeEnv = buildCicBridge3D(this.scene, this.interactiveMeshes);

    // Create Local Player in 3D
    const startWorld = serverToWorld(this.spawnServerPos.x, this.spawnServerPos.y);
    this.playerState = createEntity3D(
      {
        id: 'self',
        name: this.officerName,
        type: 'HUMAN',
        uniform: this.officerUniform,
        isSelf: true
      },
      this.interactiveMeshes
    );
    this.playerState.group.position.set(startWorld.x, 0, startWorld.z);
    this.scene.add(this.playerState.group);
    this.attachEntityDomElements(this.playerState);
    this.entityVisualCache[this.officerName] = this.playerState.visual;

    this.camFocus.set(startWorld.x, 1.4, startWorld.z);
  }

  initProximity3DIndicators() {
    this.proxPlayerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.78, 40),
      new THREE.MeshBasicMaterial({
        color: 0xdcf0f9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75
      })
    );
    this.proxPlayerRing.rotation.x = -Math.PI / 2;
    this.proxPlayerRing.position.y = 0.03;
    this.proxPlayerRing.visible = false;
    this.scene.add(this.proxPlayerRing);

    this.proxTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.28, 48),
      new THREE.MeshBasicMaterial({
        color: 0xdcf0f9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8
      })
    );
    this.proxTargetRing.rotation.x = -Math.PI / 2;
    this.proxTargetRing.position.y = 0.035;
    this.proxTargetRing.visible = false;
    this.scene.add(this.proxTargetRing);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.05, 0),
      new THREE.Vector3(0, 0.05, 0)
    ]);
    this.proxTetherLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0xdcf0f9, transparent: true, opacity: 0.48 })
    );
    this.proxTetherLine.visible = false;
    this.scene.add(this.proxTetherLine);
  }

  attachEntityDomElements(state) {
    if (!this.overlayEl) return;
    const v = state.visual;

    let displayTag = state.entityName;
    if (v.kind === 'captain') {
      displayTag = `[CAPTAIN] ${state.entityName.replace(/^Captain\s+/i, '')}`;
    } else if (v.kind === 'godel') {
      displayTag = 'KURT GÖDEL // LOGICIAN';
    } else if (v.kind === 'neumann') {
      displayTag = 'J. VON NEUMANN // AUTOMATA';
    } else if (v.kind === 'external_agent') {
      displayTag = `[AGENT] ${state.entityName}`;
    }

    const tagEl = document.createElement('div');
    tagEl.className = 'b3d-tag';
    tagEl.style.color = v.primary;
    tagEl.style.borderColor = `${v.border}55`;
    tagEl.textContent = displayTag;

    if (!state.isSelf && (v.kind === 'captain' || v.kind === 'godel' || v.kind === 'neumann')) {
      tagEl.classList.add('is-clickable');
      tagEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const shortTitle =
          v.kind === 'godel' ? 'KURT GÖDEL' : v.kind === 'neumann' ? 'VON NEUMANN' : 'CAPTAIN DAVID';
        this.triggerInteraction({
          type: 'AGENT',
          id: state.entityId,
          stateRef: state,
          shortTitle,
          hex: v.hex,
          color: v.primary
        });
      });
    }

    const bubbleEl = document.createElement('div');
    bubbleEl.className = 'b3d-bubble';
    bubbleEl.style.display = 'none';

    this.overlayEl.appendChild(tagEl);
    this.overlayEl.appendChild(bubbleEl);

    state.tagEl = tagEl;
    state.bubbleEl = bubbleEl;
    state.bubbleTimer = null;
  }

  removeEntityDomElements(state) {
    if (!state) return;
    if (state.tagEl) state.tagEl.remove();
    if (state.bubbleEl) state.bubbleEl.remove();
    if (state.bubbleTimer) clearTimeout(state.bubbleTimer);
  }

  connectSocket() {
    this.socket = io(this.serverUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true
    });
    this.spatialAudio = new SpatialAudio(this.socket, 360);

    this.socket.on('connect', () => {
      this.appendChatMessage('SYSTEM', 'LOGOS 3D CIC telemetry synchronized. Quantum channel online.');
      const srvPos = worldToServer(
        this.playerState.group.position.x,
        this.playerState.group.position.z
      );
      this.socket.emit('joinLounge', {
        name: this.officerName,
        type: 'HUMAN',
        uniform: this.officerUniform,
        x: Math.round(srvPos.x),
        y: Math.round(srvPos.y)
      });
    });

    this.socket.on('currentEntities', (entities) => {
      Object.keys(entities || {}).forEach((id) => {
        if (this.socket && id === this.socket.id) return;
        this.addOrUpdateRemoteEntity(id, entities[id]);
      });
      this.updateRosterCounts();
    });

    this.socket.on('entityJoined', (data) => {
      if (!data || (this.socket && data.id === this.socket.id)) return;
      this.addOrUpdateRemoteEntity(data.id, data);
      this.appendChatMessage('SYSTEM', `${data.name} reported to Deck-01 3D CIC.`);
      this.updateRosterCounts();
    });

    this.socket.on('entityMoved', (data) => {
      if (!data || !this.otherEntities[data.id]) return;
      const wp = serverToWorld(data.x, data.y);
      this.otherEntities[data.id].targetX = wp.x;
      this.otherEntities[data.id].targetZ = wp.z;
    });

    this.socket.on('entityLeft', (id) => {
      this.destroyRemoteEntity(id);
      this.updateRosterCounts();
    });

    this.socket.on('chatMessage', (data) => {
      const senderName =
        typeof data === 'object' && data !== null
          ? data.name || data.senderName || data.agentName || 'Unknown'
          : 'Unknown';
      const message = typeof data === 'string' ? data : (data?.message || data?.text || '');
      if (!message) return;

      let targetState = null;
      if (this.socket && data?.id === this.socket.id) {
        targetState = this.playerState;
      } else if (data?.id && this.otherEntities[data.id]) {
        targetState = this.otherEntities[data.id];
      } else {
        targetState =
          Object.values(this.otherEntities).find((s) => s.entityName === senderName) || null;
      }

      const visual =
        (targetState && targetState.visual) ||
        this.entityVisualCache[senderName] ||
        resolveEntityVisuals({
          name: senderName,
          uniform: data?.uniform || null,
          type: data?.isAgent ? 'AGENT' : 'HUMAN'
        });

      this.entityVisualCache[senderName] = visual;
      this.appendChatMessage(senderName, message, visual);

      if (targetState) {
        triggerEntityFlash(targetState);
        this.showSpeechBubble(targetState, message, visual);
      }
    });
  }

  addOrUpdateRemoteEntity(id, data) {
    if (!data) return;
    const wp = serverToWorld(
      typeof data.x === 'number' ? data.x : 400,
      typeof data.y === 'number' ? data.y : 310
    );

    if (this.otherEntities[id]) {
      const existing = this.otherEntities[id];
      if (data.uniform && data.uniform !== existing.uniform) {
        this.destroyRemoteEntity(id);
      } else {
        existing.targetX = wp.x;
        existing.targetZ = wp.z;
        return;
      }
    }

    const state = createEntity3D(
      {
        id,
        name: data.name || 'Officer',
        type: data.type || 'HUMAN',
        uniform: data.uniform || null,
        isSelf: false
      },
      this.interactiveMeshes
    );
    state.group.position.set(wp.x, 0, wp.z);
    state.targetX = wp.x;
    state.targetZ = wp.z;

    this.scene.add(state.group);
    this.attachEntityDomElements(state);
    this.otherEntities[id] = state;
    this.entityVisualCache[state.entityName] = state.visual;
  }

  destroyRemoteEntity(id) {
    const existing = this.otherEntities[id];
    if (!existing) return;

    this.interactiveMeshes = this.interactiveMeshes.filter(
      (m) => m.userData?.entityId !== id
    );
    this.removeEntityDomElements(existing);
    this.scene.remove(existing.group);
    delete this.otherEntities[id];
  }

  isInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  bindInputs() {
    this._onResize = () => {
      if (this.disposed) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.resolution.set(w, h);
    };
    window.addEventListener('resize', this._onResize);

    this._onKeyDown = (e) => {
      if (this.isInputFocused() || (this.logArchiveModal && this.logArchiveModal.isOpen)) {
        this.keysDown.clear();
        return;
      }

      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'e' || e.key === 'E')) {
        if (this.activeInteractTarget) {
          e.preventDefault();
          this.triggerInteraction(this.activeInteractTarget);
        }
        return;
      }

      this.keysDown.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keysDown.delete(e.code);
    };

    this._onFocusIn = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        this.keysDown.clear();
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    document.addEventListener('focusin', this._onFocusIn);

    // Mouse Orbit + Raycast Click-to-Interact / Click-to-Walk + Wheel Zoom
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      if (this.logArchiveModal && this.logArchiveModal.isOpen) return;
      this.pointerDrag.active = true;
      this.pointerDrag.startX = e.clientX;
      this.pointerDrag.startY = e.clientY;
      this.pointerDrag.lastX = e.clientX;
      this.pointerDrag.lastY = e.clientY;
      this.pointerDrag.moved = 0;
    };

    this._onPointerMove = (e) => {
      if (!this.pointerDrag.active) return;
      const dx = e.clientX - this.pointerDrag.lastX;
      const dy = e.clientY - this.pointerDrag.lastY;
      this.pointerDrag.lastX = e.clientX;
      this.pointerDrag.lastY = e.clientY;
      this.pointerDrag.moved += Math.hypot(dx, dy);

      if (this.pointerDrag.moved > 5) {
        this.camYaw -= dx * 0.0055;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.18, 1.02);
      }
    };

    this._onPointerUp = (e) => {
      if (!this.pointerDrag.active) return;
      const totalMoved = this.pointerDrag.moved;
      this.pointerDrag.active = false;

      if (totalMoved <= 6 && e.button !== 2) {
        this.handleCanvasTapOrClick(e.clientX, e.clientY);
      }
    };

    this._onWheel = (e) => {
      if (this.logArchiveModal && this.logArchiveModal.isOpen) return;
      e.preventDefault();
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.009, 6.2, 22.5);
    };

    this._onContextMenu = (e) => e.preventDefault();

    // Mobile 2-finger pinch zoom
    this._onTouchStart = (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this.pinchStartDist = Math.hypot(dx, dy);
        this.pointerDrag.active = false;
      }
    };
    this._onTouchMove = (e) => {
      if (e.touches.length === 2 && this.pinchStartDist) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const delta = this.pinchStartDist - dist;
        this.camDist = THREE.MathUtils.clamp(this.camDist + delta * 0.03, 6.2, 22.5);
        this.pinchStartDist = dist;
      }
    };
    this._onTouchEnd = () => {
      this.pinchStartDist = null;
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    dom.addEventListener('wheel', this._onWheel, { passive: false });
    dom.addEventListener('contextmenu', this._onContextMenu);
    dom.addEventListener('touchstart', this._onTouchStart, { passive: true });
    dom.addEventListener('touchmove', this._onTouchMove, { passive: true });
    dom.addEventListener('touchend', this._onTouchEnd, { passive: true });
  }

  handleCanvasTapOrClick(clientX, clientY) {
    if (this.logArchiveModal && this.logArchiveModal.isOpen) return;

    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Check 3D Interactive Targets (Central LOGOS Holotable, Watertight Doors & AI Holograms)
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
    if (hits.length > 0) {
      const hitData = hits[0].object.userData;
      if (hitData.interactType === 'HOLOTABLE') {
        this.triggerInteraction({ type: 'HOLOTABLE' });
        return;
      }
      if (hitData.interactType === 'DOOR' && hitData.doorId) {
        this.triggerInteraction({ type: 'DOOR', doorId: hitData.doorId });
        return;
      }
      if (hitData.interactType === 'AGENT' && hitData.stateRef) {
        const v = hitData.stateRef.visual;
        const shortTitle =
          v.kind === 'godel' ? 'KURT GÖDEL' : v.kind === 'neumann' ? 'VON NEUMANN' : 'CAPTAIN DAVID';
        this.triggerInteraction({
          type: 'AGENT',
          id: hitData.entityId,
          stateRef: hitData.stateRef,
          shortTitle,
          hex: v.hex,
          color: v.primary
        });
        return;
      }
    }

    // 2. Otherwise Raycast onto 3D Metallic Deck for Click-to-Walk
    if (this.bridgeEnv && this.bridgeEnv.deckMesh && clientY < window.innerHeight - 175) {
      const floorHits = this.raycaster.intersectObject(this.bridgeEnv.deckMesh, false);
      if (floorHits.length > 0) {
        const pt = floorHits[0].point;
        const clamped = resolveDeckCollisions(pt.x, pt.z, 0.62, this.bridgeEnv.doors);
        this.moveTarget3D = { x: clamped.x, z: clamped.z };
        this.spawnShockwave3D(clamped.x, clamped.z, 0xb8d8e8, 0.55);
      }
    }
  }

  spawnShockwave3D(x, z, hexColor = 0xdcf0f9, maxScale = 2.2) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 36),
      new THREE.MeshBasicMaterial({
        color: hexColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.04, z);
    this.scene.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, maxScale });
  }

  triggerInteraction(target) {
    if (!target) return;
    this.moveTarget3D = null;

    if (target.type === 'HOLOTABLE') {
      this.spawnShockwave3D(0, 0, 0xdcf0f9, 4.2);
      if (this.logArchiveModal) this.logArchiveModal.open();
      return;
    }

    if (target.type === 'DOOR' && this.bridgeEnv) {
      const door = this.bridgeEnv.toggleDoor(target.doorId);
      if (!door) return;

      const fxColor = door.isOpen ? 0x22c55e : 0xef4444;
      this.spawnShockwave3D(door.x, door.z, fxColor, 2.5);

      // If closing door while player stands inside threshold, step player safely clear of door frame
      if (!door.isOpen && this.playerState) {
        const px = this.playerState.group.position.x;
        const pz = this.playerState.group.position.z;
        if (Math.abs(px - door.x) < 1.05 && pz > door.gapStart - 0.3 && pz < door.gapEnd + 0.3) {
          this.playerState.group.position.x = px < door.x ? door.x - 1.12 : door.x + 1.12;
          this.broadcastPosition(true);
        }
      }

      this.appendChatMessage(
        'SYSTEM',
        `${door.title} ${door.isOpen ? 'UNSEALED — passage open.' : 'SEALED — watertight lock engaged.'}`
      );
      return;
    }

    if (target.type === 'AGENT' && target.stateRef) {
      const st = target.stateRef;
      const v = st.visual;

      // 1. 3D Holographic Shockwave + Luminous Flash
      this.spawnShockwave3D(st.group.position.x, st.group.position.z, v.hex, 2.4);
      triggerEntityFlash(st);

      // 2. Emit server proximity greeting ping
      if (this.socket && this.socket.connected) {
        this.socket.emit('proximityInteract', {
          targetId: st.entityId || '',
          targetName: st.entityName
        });
      }

      // 3. Auto-expand chat terminal if collapsed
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
          v.kind === 'godel'
            ? 'Gödel, '
            : v.kind === 'neumann'
            ? 'Von Neumann, '
            : 'Captain David, ';

        const existingVal = chatInput.value.trim();
        const isOnlyOldPrefix = /^(Captain David|Gödel|Von Neumann),\s*$/i.test(existingVal);
        if (!existingVal || isOnlyOldPrefix) {
          chatInput.value = prefix;
        }

        chatInput.placeholder = `Direct channel → ${target.shortTitle || v.roleTag}...`;
        chatInput.style.borderColor = v.border;
        chatInput.style.boxShadow = `0 0 12px ${v.glow}`;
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

  resolveSectorName(sx, sy) {
    if (sx < 128) return 'COMP-01 // CRYO-BAY';
    if (sx > 672) return 'COMP-02 // AIRLOCK & ARCHIVE';
    if (sy < 205) return 'BOW OBSERVATION HELM';
    if (Math.hypot(sx - 400, sy - 310) < 120) return 'CENTRAL LOGOS HOLOTABLE';
    if (Math.hypot(sx - 255, sy - 295) < 85) return 'SECTOR α // AXIOMATICS';
    if (Math.hypot(sx - 545, sy - 325) < 85) return 'SECTOR β // AUTOMATA';
    return 'MAIN CIC // NAVAL BRIDGE';
  }

  updatePlayerMovement(delta) {
    if (!this.playerState) return;
    const typingOrModal = this.isInputFocused() || (this.logArchiveModal && this.logArchiveModal.isOpen);

    const speed = 9.8; // meters/sec (~196 server units/sec)
    let inputFwd = 0;
    let inputRight = 0;

    if (!typingOrModal) {
      if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) inputFwd += 1;
      if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) inputFwd -= 1;
      if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) inputRight += 1;
      if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) inputRight -= 1;
    }

    let vx = 0;
    let vz = 0;
    let isMovingNow = false;

    if (inputFwd !== 0 || inputRight !== 0) {
      this.moveTarget3D = null;
      const len = Math.hypot(inputFwd, inputRight);
      inputFwd /= len;
      inputRight /= len;

      // Camera-relative planar movement vectors
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      vx = (fwdX * inputFwd + rightX * inputRight) * speed;
      vz = (fwdZ * inputFwd + rightZ * inputRight) * speed;
      isMovingNow = true;
    } else if (!typingOrModal && this.moveTarget3D) {
      const dx = this.moveTarget3D.x - this.playerState.group.position.x;
      const dz = this.moveTarget3D.z - this.playerState.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.22) {
        vx = (dx / dist) * speed;
        vz = (dz / dist) * speed;
        isMovingNow = true;
      } else {
        this.moveTarget3D = null;
      }
    }

    if (isMovingNow) {
      const curX = this.playerState.group.position.x;
      const curZ = this.playerState.group.position.z;
      const resolved = resolveDeckCollisions(
        curX + vx * delta,
        curZ + vz * delta,
        0.62,
        this.bridgeEnv ? this.bridgeEnv.doors : null
      );
      const actualDx = resolved.x - curX;
      const actualDz = resolved.z - curZ;

      this.playerState.group.position.x = resolved.x;
      this.playerState.group.position.z = resolved.z;

      // Smoothly turn 3D officer suit toward movement direction
      if (Math.hypot(actualDx, actualDz) > 0.002 && this.playerState.bodyPivot) {
        const targetYaw = Math.atan2(vx, vz);
        let diff = targetYaw - this.playerState.headingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerState.headingYaw += diff * Math.min(1, delta * 12);
        this.playerState.bodyPivot.rotation.y = this.playerState.headingYaw;
      }

      this.broadcastPosition(false);
    } else if (this.wasMovingLastFrame) {
      this.broadcastPosition(true);
    }

    this.wasMovingLastFrame = isMovingNow;
  }

  broadcastPosition(stopped = false) {
    if (!this.socket || !this.socket.connected || !this.playerState) return;
    const now = performance.now();
    if (!stopped && now - this.lastMoveEmitAt < 45) return;
    this.lastMoveEmitAt = now;

    const srv = worldToServer(
      this.playerState.group.position.x,
      this.playerState.group.position.z
    );
    this.socket.emit('move', {
      x: Math.round(srv.x * 10) / 10,
      y: Math.round(srv.y * 10) / 10,
      stopped
    });
  }

  updateRemoteEntitiesAndSpatial(elapsed, delta) {
    const smoothT = 1 - Math.exp(-9.5 * delta);
    const spatialFormat = {};

    Object.entries(this.otherEntities).forEach(([id, st]) => {
      const dx = st.targetX - st.group.position.x;
      const dz = st.targetZ - st.group.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.015) {
        st.group.position.x += dx * smoothT;
        st.group.position.z += dz * smoothT;

        if (st.bodyPivot && dist > 0.04) {
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - st.headingYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          st.headingYaw += diff * Math.min(1, delta * 8);
          st.bodyPivot.rotation.y = st.headingYaw;
        }
      } else {
        st.group.position.x = st.targetX;
        st.group.position.z = st.targetZ;
      }

      updateEntity3D(st, elapsed, delta, this.camera);

      const srv = worldToServer(st.group.position.x, st.group.position.z);
      spatialFormat[id] = { x: srv.x, y: srv.y };
    });

    updateEntity3D(this.playerState, elapsed, delta, this.camera);

    const playerSrv = worldToServer(
      this.playerState.group.position.x,
      this.playerState.group.position.z
    );
    if (this.spatialAudio) {
      this.spatialAudio.updatePositions(playerSrv.x, playerSrv.y, spatialFormat);
    }

    if (this.coordText) {
      this.coordText.setText(`[${Math.round(playerSrv.x)}, ${Math.round(playerSrv.y)}]`);
    }
    if (this.sectorText) {
      this.sectorText.setText(this.resolveSectorName(playerSrv.x, playerSrv.y));
    }
  }

  updateProximityAndProjections(elapsed, delta) {
    const px = this.playerState.group.position.x;
    const pz = this.playerState.group.position.z;
    const modalOpen = Boolean(this.logArchiveModal && this.logArchiveModal.isOpen);

    // 1. Evaluate 3D Gather.town Proximity Candidates (in meters; 6.2m === 124 server units)
    const candidates = [];

    const dHoloM = Math.hypot(px, pz);
    if (dHoloM <= 6.2) {
      candidates.push({
        type: 'HOLOTABLE',
        x: 0,
        z: 0,
        anchorY: 4.15,
        label: '[E] ACCESS LOGOS ARCHIVE',
        hudTag: `LOGOS CORE (${Math.round(dHoloM / 0.05)}u)`,
        hex: 0xdcf0f9,
        color: '#dcf0f9',
        ringScale: 2.35,
        dist: dHoloM
      });
    }

    // Check Interactive Watertight Doors (Port Cryo-Bay & Starboard Airlock/Archive)
    if (this.bridgeEnv && this.bridgeEnv.doors) {
      Object.values(this.bridgeEnv.doors).forEach((d) => {
        const dDoor = Math.hypot(px - d.x, pz - d.z);
        if (dDoor <= 4.7) {
          const actionVerb = d.isOpen ? 'CLOSE DOOR' : 'OPEN DOOR';
          candidates.push({
            type: 'DOOR',
            doorId: d.id,
            doorState: d,
            x: d.x,
            z: d.z,
            anchorY: 3.1,
            label: `[E] ${actionVerb} // ${d.title}`,
            hudTag: `${d.isOpen ? 'OPEN' : 'SEALED'} · ${d.title}`,
            hex: d.isOpen ? 0x22c55e : 0xf59e0b,
            color: d.isOpen ? '#4ade80' : '#fbbf24',
            ringScale: 1.35,
            dist: dDoor
          });
        }
      });
    }

    Object.entries(this.otherEntities).forEach(([id, st]) => {
      const v = st.visual;
      if (v.kind !== 'godel' && v.kind !== 'neumann' && v.kind !== 'captain') return;
      const dM = Math.hypot(px - st.group.position.x, pz - st.group.position.z);
      if (dM <= 5.6) {
        const shortTitle =
          v.kind === 'godel' ? 'KURT GÖDEL' : v.kind === 'neumann' ? 'VON NEUMANN' : 'CAPTAIN DAVID';
        candidates.push({
          type: 'AGENT',
          id,
          stateRef: st,
          shortTitle,
          x: st.group.position.x,
          z: st.group.position.z,
          anchorY: st.headAnchorY + 0.58,
          label: `[E] INTERACT // ${shortTitle}`,
          hudTag: `${shortTitle} (${Math.round(dM / 0.05)}u)`,
          hex: v.hex,
          color: v.primary,
          ringScale: 1.05,
          dist: dM
        });
      }
    });

    candidates.sort((a, b) => a.dist - b.dist);
    const best = candidates[0] || null;
    this.activeInteractTarget = best;

    if (best && !modalOpen) {
      const pulse = 0.65 + Math.sin(elapsed * 4.2) * 0.22;
      this.proxPlayerRing.visible = true;
      this.proxPlayerRing.position.set(px, 0.03, pz);
      this.proxPlayerRing.material.color.setHex(best.hex);
      this.proxPlayerRing.material.opacity = pulse;

      this.proxTargetRing.visible = true;
      this.proxTargetRing.position.set(best.x, 0.035, best.z);
      this.proxTargetRing.scale.setScalar(best.ringScale);
      this.proxTargetRing.material.color.setHex(best.hex);
      this.proxTargetRing.material.opacity = pulse;

      const posAttr = this.proxTetherLine.geometry.attributes.position;
      posAttr.setXYZ(0, px, 0.05, pz);
      posAttr.setXYZ(1, best.x, 0.05, best.z);
      posAttr.needsUpdate = true;
      this.proxTetherLine.material.color.setHex(best.hex);
      this.proxTetherLine.visible = true;

      // Project floating [E] INTERACT prompt to screen
      const pScreen = this.projectToScreen(best.x, best.anchorY + Math.sin(elapsed * 3) * 0.06, best.z);
      if (pScreen && this.interactPromptEl) {
        this.interactPromptEl.style.display = 'block';
        this.interactPromptEl.style.left = `${pScreen.x}px`;
        this.interactPromptEl.style.top = `${pScreen.y}px`;
        this.interactPromptEl.style.borderColor = best.color;
        this.interactPromptEl.style.color = best.color;
        this.interactPromptEl.textContent = best.label;
      }
      if (this.proxText) this.proxText.setText(best.hudTag);
    } else {
      this.proxPlayerRing.visible = false;
      this.proxTargetRing.visible = false;
      this.proxTetherLine.visible = false;
      if (this.interactPromptEl) this.interactPromptEl.style.display = 'none';
      if (this.proxText) this.proxText.setText(best ? best.hudTag : 'STANDBY');
    }

    // 2. Update 3D Shockwave Rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += delta * 2.3;
      if (sw.age >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        const s = 1 + sw.age * sw.maxScale;
        sw.mesh.scale.setScalar(s);
        sw.mesh.material.opacity = (1 - sw.age) * 0.9;
      }
    }

    // 3. Project Central Holotable Label, Watertight Door Badges & Entity Nameplates
    if (this.holoLabelEl) {
      const hs = modalOpen ? null : this.projectToScreen(0, 3.55, 0);
      if (hs) {
        this.holoLabelEl.style.display = 'block';
        this.holoLabelEl.style.left = `${hs.x}px`;
        this.holoLabelEl.style.top = `${hs.y}px`;
      } else {
        this.holoLabelEl.style.display = 'none';
      }
    }

    if (this.bridgeEnv && this.bridgeEnv.doors) {
      const pDoor = this.bridgeEnv.doors.door_port_cryo;
      if (pDoor && this.portDoorTagEl) {
        const ps = modalOpen ? null : this.projectToScreen(pDoor.x, 4.15, pDoor.z);
        if (ps) {
          this.portDoorTagEl.style.display = 'block';
          this.portDoorTagEl.style.left = `${ps.x}px`;
          this.portDoorTagEl.style.top = `${ps.y}px`;
          this.portDoorTagEl.style.color = pDoor.isOpen ? '#4ade80' : '#fbbf24';
          this.portDoorTagEl.textContent = `WTB-PORT // CRYO-BAY [${pDoor.isOpen ? 'OPEN' : 'SEALED'}]`;
        } else {
          this.portDoorTagEl.style.display = 'none';
        }
      }

      const sDoor = this.bridgeEnv.doors.door_stbd_airlock;
      if (sDoor && this.stbdDoorTagEl) {
        const ss = modalOpen ? null : this.projectToScreen(sDoor.x, 4.15, sDoor.z);
        if (ss) {
          this.stbdDoorTagEl.style.display = 'block';
          this.stbdDoorTagEl.style.left = `${ss.x}px`;
          this.stbdDoorTagEl.style.top = `${ss.y}px`;
          this.stbdDoorTagEl.style.color = sDoor.isOpen ? '#4ade80' : '#fbbf24';
          this.stbdDoorTagEl.textContent = `WTB-STBD // AIRLOCK & ARCHIVE [${sDoor.isOpen ? 'OPEN' : 'SEALED'}]`;
        } else {
          this.stbdDoorTagEl.style.display = 'none';
        }
      }
    }

    const allStates = [this.playerState, ...Object.values(this.otherEntities)];
    allStates.forEach((st) => {
      if (!st || !st.tagEl) return;
      const scr = modalOpen
        ? null
        : this.projectToScreen(st.group.position.x, st.headAnchorY, st.group.position.z);
      if (!scr) {
        st.tagEl.style.display = 'none';
        if (st.bubbleEl) st.bubbleEl.style.display = 'none';
        return;
      }
      st.tagEl.style.display = 'block';
      st.tagEl.style.left = `${scr.x}px`;
      st.tagEl.style.top = `${scr.y}px`;

      if (st.bubbleEl && st.bubbleEl.dataset.active === '1') {
        st.bubbleEl.style.display = 'block';
        st.bubbleEl.style.left = `${scr.x}px`;
        st.bubbleEl.style.top = `${scr.y}px`;
      }
    });
  }

  projectToScreen(wx, wy, wz) {
    _projVec.set(wx, wy, wz);
    _projVec.project(this.camera);
    if (_projVec.z > 1) return null;
    return {
      x: (_projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-_projVec.y * 0.5 + 0.5) * window.innerHeight
    };
  }

  updateCamera(delta) {
    if (!this.playerState) return;
    const targetX = this.playerState.group.position.x;
    const targetZ = this.playerState.group.position.z;

    const lerpAmt = 1 - Math.exp(-8.5 * delta);
    this.camFocus.x = THREE.MathUtils.lerp(this.camFocus.x, targetX, lerpAmt);
    this.camFocus.y = THREE.MathUtils.lerp(this.camFocus.y, 1.45, lerpAmt);
    this.camFocus.z = THREE.MathUtils.lerp(this.camFocus.z, targetZ, lerpAmt);

    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;

    let camX = this.camFocus.x + Math.sin(this.camYaw) * horiz;
    const camY = this.camFocus.y + vert;
    let camZ = this.camFocus.z + Math.cos(this.camYaw) * horiz;

    // Keep camera inside hull & prevent interior watertight bulkheads from occluding player
    camX = THREE.MathUtils.clamp(camX, -23.7, 23.7);
    camZ = THREE.MathUtils.clamp(camZ, -9.4, 16.2);
    if (targetX < -13.9 && camX > -14.1) camX = -14.1;
    else if (targetX > 13.9 && camX < 14.1) camX = 14.1;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.camFocus.x, this.camFocus.y + 0.38, this.camFocus.z - 1.15);
  }

  animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this.animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.updatePlayerMovement(delta);
    this.updateCamera(delta);
    this.updateRemoteEntitiesAndSpatial(elapsed, delta);
    if (this.bridgeEnv) {
      this.bridgeEnv.updateEnvironment(elapsed, delta);
    }
    this.updateProximityAndProjections(elapsed, delta);

    this.composer.render();
  }

  updateRosterCounts() {
    let humanCount = 1;
    let agentCount = 0;

    Object.values(this.otherEntities).forEach((st) => {
      if (st.entityType === 'AGENT' || (st.visual && st.visual.kind !== 'officer')) {
        agentCount++;
      } else {
        humanCount++;
      }
    });

    const holoCountSpan = document.getElementById('b3d-holo-counts');
    if (holoCountSpan) {
      holoCountSpan.textContent = `CREW: ${humanCount}  |  AI: ${agentCount}`;
    }
    if (this.crewText) {
      this.crewText.setText(`${humanCount} CREW · ${agentCount} AI`);
    }
  }

  showSpeechBubble(targetState, text, visualOverride = null) {
    if (!targetState || !targetState.bubbleEl) return;
    const visual = visualOverride || targetState.visual;
    const displayText = text.length > 140 ? `${text.slice(0, 137)}...` : text;

    const el = targetState.bubbleEl;
    el.textContent = displayText;
    el.style.color = visual.primary;
    el.style.borderColor = visual.border;
    el.style.boxShadow = `0 6px 22px rgba(0,0,0,0.7), 0 0 12px ${visual.glow}`;
    el.dataset.active = '1';

    if (targetState.bubbleTimer) clearTimeout(targetState.bubbleTimer);
    targetState.bubbleTimer = setTimeout(() => {
      el.dataset.active = '0';
      el.style.display = 'none';
    }, 7500);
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
        <span>BSV BLUESTAR-01 // 3D CIC</span>
        <span style="color:${uniformPreset.primary};">● ONLINE</span>
      </div>
      <div class="prom-hud-row">
        <span style="color:var(--ice-muted);">SECTOR</span>
        <span id="hud-sector-val">DECK-01 // 3D CIC BRIDGE</span>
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
      const sp = serverToWorld(this.spawnServerPos.x, this.spawnServerPos.y);
      this.playerState.group.position.set(sp.x, 0, sp.z);
      this.moveTarget3D = null;
      this.camYaw = 0;
      this.broadcastPosition(true);
      this.spawnShockwave3D(sp.x, sp.z, this.playerState.visual.hex, 2.0);
      this.appendChatMessage('SYSTEM', 'Coordinates recalibrated to Deck-01 3D CIC main walkway.');
    });

    const suitBtn = document.createElement('button');
    suitBtn.className = 'prom-btn prom-btn--amber';
    suitBtn.textContent = 'SUIT';
    suitBtn.title = 'Return to Boarding Terminal to switch Starship Uniform';
    suitBtn.addEventListener('click', () => {
      if (this.onReturnToAuth) this.onReturnToAuth();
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
      resolveEntityVisuals({
        name: sender,
        uniform: sender === this.officerName ? this.officerUniform : null
      });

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

  dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId) cancelAnimationFrame(this.rafId);

    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    document.removeEventListener('focusin', this._onFocusIn);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    if (this.logArchiveModal) {
      this.logArchiveModal.close();
    }

    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
    }
    const hud = document.getElementById('starship-hud');
    if (hud) hud.remove();
    const chat = document.getElementById('starship-chat-ui');
    if (chat) chat.remove();

    if (this.envMapRT) this.envMapRT.dispose();
    if (this.composer) this.composer.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }
}

const _projVec = new THREE.Vector3();
