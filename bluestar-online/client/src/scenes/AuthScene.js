import Phaser from 'phaser';
import {
  UNIFORM_PRESETS,
  UNIFORMS_BY_ID,
  resolveEntityVisuals,
  createHologramSvg
} from '../utils/hologramAvatars.js';

export default class AuthScene extends Phaser.Scene {
  constructor() {
    super({ key: 'AuthScene' });
    this.orbitalGraphics = null;
    this.angleTick = 0;
  }

  create() {
    const oldHud = document.getElementById('starship-hud');
    if (oldHud) oldHud.remove();
    const oldChat = document.getElementById('starship-chat-ui');
    if (oldChat) oldChat.remove();
    const oldModal = document.getElementById('logos-archive-modal');
    if (oldModal) oldModal.remove();

    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#04070b');

    this.bgGrid = this.add.graphics();
    this.drawTelemetryBackdrop(width, height);

    this.orbitalGraphics = this.add.graphics();

    this._onResize = (gameSize) => {
      this.drawTelemetryBackdrop(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this._onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this._onResize);
    });

    this.mountBoardingTerminal();
  }

  drawTelemetryBackdrop(width, height) {
    if (!this.bgGrid) return;
    this.bgGrid.clear();

    this.bgGrid.lineStyle(1, 0x82a6ba, 0.05);
    const step = 72;
    for (let x = 0; x < width; x += step) {
      this.bgGrid.lineBetween(x, 0, x, height);
    }
    for (let y = 0; y < height; y += step) {
      this.bgGrid.lineBetween(0, y, width, y);
    }

    this.bgGrid.fillStyle(0xdcf0f9, 0.18);
    for (let i = 0; i < 48; i++) {
      const sx = (i * 197) % Math.max(width, 300);
      const sy = (i * 131) % Math.max(height, 300);
      this.bgGrid.fillCircle(sx, sy, i % 4 === 0 ? 1.4 : 0.9);
    }
  }

  update() {
    if (!this.orbitalGraphics) return;
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    this.angleTick += 0.0035;
    this.orbitalGraphics.clear();

    this.orbitalGraphics.lineStyle(1, 0xb8d8e8, 0.09);
    this.orbitalGraphics.strokeCircle(cx, cy, Math.min(width, height) * 0.42);

    this.orbitalGraphics.lineStyle(1, 0xb8d8e8, 0.06);
    this.orbitalGraphics.beginPath();
    this.orbitalGraphics.arc(
      cx,
      cy,
      Math.min(width, height) * 0.46,
      this.angleTick,
      this.angleTick + Math.PI * 1.15
    );
    this.orbitalGraphics.strokePath();
  }

  mountBoardingTerminal() {
    let savedName = localStorage.getItem('bluestar_officer_name');
    if (!savedName) {
      savedName = `Officer_${Math.floor(1000 + Math.random() * 9000)}`;
    }

    let selectedUniform = localStorage.getItem('bluestar_officer_uniform');
    if (!UNIFORMS_BY_ID[selectedUniform]) {
      selectedUniform = UNIFORM_PRESETS[0].id;
    }

    const uiLayer = document.getElementById('ui-layer');
    uiLayer.innerHTML = `
      <div class="prom-auth-wrap interactive">
        <div class="prom-panel prom-auth-card">
          <div class="prom-kicker">
            <span><span class="prom-status-dot"></span>LOGOS DEEP SPACE TELEMETRY</span>
            <span>BSV BLUESTAR-01</span>
          </div>

          <h1 class="prom-title">BLUESTAR-01 BRIDGE</h1>
          <div class="prom-subtitle">TACTICAL CIC HOLOTABLE &amp; AUTONOMOUS LOGICIAN DECK</div>

          <div class="prom-diag-strip">
            <div class="prom-diag-cell">
              <div class="prom-diag-label">ATMO / HULL</div>
              <div class="prom-diag-val">21.0% O2 · NOMINAL</div>
            </div>
            <div class="prom-diag-cell">
              <div class="prom-diag-label">LOGOS ARCHIVE</div>
              <div class="prom-diag-val">40 ENTRIES ONLINE</div>
            </div>
            <div class="prom-diag-cell">
              <div class="prom-diag-label">CIC AI ROSTER</div>
              <div class="prom-diag-val">DAVID · GÖDEL · NEUMANN</div>
            </div>
          </div>

          <div style="margin-bottom: 18px;">
            <label class="prom-field-label" for="prom-callsign-input">CREW CALLSIGN IDENTIFICATION</label>
            <input
              id="prom-callsign-input"
              class="prom-input"
              type="text"
              maxlength="24"
              value="${savedName.replace(/"/g, '&quot;')}"
              placeholder="Enter Officer Callsign..."
            />
          </div>

          <div>
            <span class="prom-field-label">SELECT STARSHIP UNIFORM SPECIFICATION</span>
            <div class="prom-uniform-grid" id="prom-uniform-grid">
              ${UNIFORM_PRESETS.map((u) => {
                const isSelected = u.id === selectedUniform;
                const visual = resolveEntityVisuals({ name: 'Officer', uniform: u.id, type: 'HUMAN' });
                return `
                  <button
                    type="button"
                    class="prom-uniform-card ${isSelected ? 'is-selected' : ''}"
                    data-uniform-id="${u.id}"
                    style="border-color: ${isSelected ? u.border : 'rgba(140,178,198,0.16)'};"
                  >
                    <div style="flex-shrink:0;">${createHologramSvg(visual, 40)}</div>
                    <div class="prom-uniform-meta">
                      <div class="prom-uniform-code" style="color:${u.primary};">${u.code}</div>
                      <div class="prom-uniform-name" style="color:${u.primary};">${u.title}</div>
                      <div class="prom-uniform-desc">Spec: ${u.spec}</div>
                    </div>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <button id="prom-board-btn" class="prom-btn" style="width: 100%; padding: 12px 18px; font-size: 12px; letter-spacing: 2.4px;">
            [ INITIALIZE BRIDGE BOARDING ]
          </button>

          <div class="prom-auth-footer">
            <span>ARCHIVAL CREDITS // BSV BLUESTAR-01 V1</span>
            <a
              href="https://github.com/AccessNotEssence"
              target="_blank"
              rel="noopener noreferrer"
              class="prom-credit-link"
            >GITHUB // AccessNotEssence</a>
          </div>
        </div>
      </div>
    `;

    const gridEl = document.getElementById('prom-uniform-grid');
    gridEl.querySelectorAll('[data-uniform-id]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedUniform = card.getAttribute('data-uniform-id');
        gridEl.querySelectorAll('[data-uniform-id]').forEach((el) => {
          const id = el.getAttribute('data-uniform-id');
          const preset = UNIFORMS_BY_ID[id];
          const active = id === selectedUniform;
          el.classList.toggle('is-selected', active);
          el.style.borderColor = active ? preset.border : 'rgba(140,178,198,0.16)';
        });
      });
    });

    const inputEl = document.getElementById('prom-callsign-input');
    inputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        this.completeBoarding(inputEl.value, selectedUniform);
      }
    });

    document.getElementById('prom-board-btn').addEventListener('click', () => {
      this.completeBoarding(inputEl.value, selectedUniform);
    });
  }

  completeBoarding(rawName, uniformId) {
    const cleanName = String(rawName || '').trim() || `Officer_${Math.floor(1000 + Math.random() * 9000)}`;
    const validUniform = UNIFORMS_BY_ID[uniformId] ? uniformId : UNIFORM_PRESETS[0].id;

    localStorage.setItem('bluestar_officer_name', cleanName);
    localStorage.setItem('bluestar_officer_uniform', validUniform);

    const uiLayer = document.getElementById('ui-layer');
    if (uiLayer) uiLayer.innerHTML = '';

    const userProfile = {
      id: 'usr_' + Math.random().toString(36).slice(2, 11),
      displayName: cleanName,
      type: 'HUMAN',
      uniform: validUniform
    };

    this.scene.start('StarshipLounge', { userProfile });
  }
}
