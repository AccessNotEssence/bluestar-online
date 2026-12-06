import {
  UNIFORM_PRESETS,
  UNIFORMS_BY_ID,
  resolveEntityVisuals,
  createHologramSvg
} from '../utils/hologramAvatars.js';

/**
 * BSV BlueStar-01 Boarding Terminal (Pure Canvas Telemetry Backdrop + DOM Auth UI).
 * Preserves 100% of the uniform selector, ARCHIVAL CREDITS, and GitHub link
 * without competing with Three.js for WebGL contexts.
 */
export default class AuthScene {
  constructor({ container, onComplete }) {
    this.container = container;
    this.onComplete = onComplete;
    this.canvas = null;
    this.ctx = null;
    this.rafId = null;
    this.angleTick = 0;
    this.disposed = false;
  }

  mount() {
    const oldHud = document.getElementById('starship-hud');
    if (oldHud) oldHud.remove();
    const oldChat = document.getElementById('starship-chat-ui');
    if (oldChat) oldChat.remove();
    const oldModal = document.getElementById('logos-archive-modal');
    if (oldModal) oldModal.remove();
    const oldOverlay = document.getElementById('bridge-3d-overlay');
    if (oldOverlay) oldOverlay.remove();

    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'width:100%;height:100%;display:block;background:#04070b;';
    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this._onResize = () => this.resizeCanvas();
    window.addEventListener('resize', this._onResize);
    this.resizeCanvas();

    this.mountBoardingTerminal();
    this.animate();
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this.animate());
    if (!this.ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const ctx = this.ctx;

    ctx.fillStyle = '#04070b';
    ctx.fillRect(0, 0, w, h);

    // Architectural grid
    ctx.strokeStyle = 'rgba(130, 166, 186, 0.05)';
    ctx.lineWidth = 1;
    const step = 72;
    ctx.beginPath();
    for (let x = 0; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Sparse starlight points
    ctx.fillStyle = 'rgba(220, 240, 249, 0.18)';
    for (let i = 0; i < 48; i++) {
      const sx = (i * 197) % Math.max(w, 300);
      const sy = (i * 131) % Math.max(h, 300);
      ctx.beginPath();
      ctx.arc(sx, sy, i % 4 === 0 ? 1.4 : 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotating orbital telemetry arc
    const cx = w / 2;
    const cy = h / 2;
    this.angleTick += 0.0035;

    ctx.strokeStyle = 'rgba(184, 216, 232, 0.09)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(w, h) * 0.42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(184, 216, 232, 0.06)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(w, h) * 0.46, this.angleTick, this.angleTick + Math.PI * 1.15);
    ctx.stroke();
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
          <div class="prom-subtitle">3D TACTICAL CIC HOLOTABLE &amp; AUTONOMOUS LOGICIAN DECK</div>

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
            <span>ARCHIVAL CREDITS // BSV BLUESTAR-01 3D</span>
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

    if (this.onComplete) {
      this.onComplete(userProfile);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    if (this.canvas) {
      this.canvas.remove();
      this.canvas = null;
    }
  }
}
