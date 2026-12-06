/**
 * BLUESTAR-01 HOLOGRAPHIC AVATAR & UNIFORM PALETTE ENGINE
 * - Supports high-resolution custom portrait PNGs in /assets/avatars/{david,godel,von_neumann}.png
 *   rendered with circular masks, dedicated holographic glow rings, and micro-scanlines.
 * - Gracefully falls back to 100% pure-code vector SVG & Canvas geometry if PNGs are absent.
 * - Enforces strict tri-part color consistency (Scene Entity + Speech Bubble + Chat Terminal).
 */

export const UNIFORM_PRESETS = [
  {
    id: 'science_ice',
    code: 'DIV-01 // XENO-SCIENCE',
    title: 'Science Officer',
    spec: 'Sterile White',
    primary: '#CFE8F3',
    secondary: '#9AC2D6',
    border: '#B8D8E8',
    glow: 'rgba(207, 232, 243, 0.32)',
    hex: 0xcfe8f3
  },
  {
    id: 'command_slate',
    code: 'DIV-02 // BRIDGE COMMAND',
    title: 'Bridge Commander',
    spec: 'Deep Slate',
    primary: '#78AEDB',
    secondary: '#5287B5',
    border: '#6FA8DC',
    glow: 'rgba(120, 174, 219, 0.32)',
    hex: 0x78aedb
  },
  {
    id: 'engineering_amber',
    code: 'DIV-03 // REACTOR ENG',
    title: 'Engineering Officer',
    spec: 'Muted Amber',
    primary: '#C98A4B',
    secondary: '#A66D35',
    border: '#C98A4B',
    glow: 'rgba(201, 138, 75, 0.30)',
    hex: 0xc98a4b
  },
  {
    id: 'synthetic_graphite',
    code: 'DIV-04 // CYBERNETIC UNIT',
    title: 'Synthetic Frame',
    spec: 'Titanium Gray',
    primary: '#9AA8B6',
    secondary: '#768594',
    border: '#9AA8B6',
    glow: 'rgba(154, 168, 182, 0.28)',
    hex: 0x9aa8b6
  }
];

export const UNIFORMS_BY_ID = Object.fromEntries(UNIFORM_PRESETS.map((u) => [u.id, u]));

const AVATAR_BASE_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/avatars/`;

export const CUSTOM_AVATAR_BASENAMES = {
  captain: 'david',
  godel: 'godel',
  neumann: 'von_neumann'
};

const AVATAR_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];

export const SPECIAL_PALETTES = {
  captain: {
    kind: 'captain',
    roleTag: 'CAPTAIN',
    primary: '#DCE4EC',
    secondary: '#C0CBD6',
    border: '#DCE4EC',
    glow: 'rgba(220, 228, 236, 0.38)',
    hex: 0xdce4ec,
    textureKey: 'holo_captain'
  },
  godel: {
    kind: 'godel',
    roleTag: 'LOGICIAN',
    primary: '#E5C158',
    secondary: '#D4AF37',
    border: '#D4AF37',
    glow: 'rgba(212, 175, 55, 0.40)',
    hex: 0xd4af37,
    textureKey: 'holo_godel'
  },
  neumann: {
    kind: 'neumann',
    roleTag: 'POLYMATHEMATICIAN',
    primary: '#E5C158',
    secondary: '#D4AF37',
    border: '#D4AF37',
    glow: 'rgba(212, 175, 55, 0.40)',
    hex: 0xd4af37,
    textureKey: 'holo_neumann'
  },
  external_agent: {
    kind: 'external_agent',
    roleTag: 'AUTONOMOUS AGENT',
    primary: '#8FD3E8',
    secondary: '#5CA0B8',
    border: '#8FD3E8',
    glow: 'rgba(143, 211, 232, 0.34)',
    hex: 0x8fd3e8,
    textureKey: 'holo_external_agent'
  },
  system: {
    kind: 'system',
    roleTag: 'TELEMETRY',
    primary: '#7D97A8',
    secondary: '#5B7485',
    border: '#688294',
    glow: 'rgba(125, 151, 168, 0.2)',
    hex: 0x7d97a8,
    textureKey: null
  }
};

// Cache of verified, successfully loaded HTMLImageElements & resolved URLs for custom portraits
const loadedAvatarImages = {
  captain: null,
  godel: null,
  neumann: null
};
const loadedAvatarUrls = {
  captain: null,
  godel: null,
  neumann: null
};
let avatarProbeStarted = false;
const avatarLoadListeners = new Set();

function probeAvatarExtensions(kind, basename, extIndex = 0) {
  if (extIndex >= AVATAR_EXTENSIONS.length || loadedAvatarImages[kind]) return;

  const url = `${AVATAR_BASE_URL}${basename}.${AVATAR_EXTENSIONS[extIndex]}`;
  const img = new Image();
  img.decoding = 'async';

  img.onload = () => {
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      loadedAvatarImages[kind] = img;
      loadedAvatarUrls[kind] = url;
      avatarLoadListeners.forEach((fn) => {
        try {
          fn(kind, img, url);
        } catch (_) {
          // ignore listener error
        }
      });
      refreshDomAvatarSlots(kind);
    } else {
      probeAvatarExtensions(kind, basename, extIndex + 1);
    }
  };

  img.onerror = () => {
    // Try next supported extension silently (.png -> .jpg -> .jpeg -> .webp)
    probeAvatarExtensions(kind, basename, extIndex + 1);
  };

  img.src = url;
}

/**
 * Quietly probe <BASE_URL>assets/avatars/{david,godel,von_neumann}.{png,jpg,jpeg,webp}.
 * If present & valid image bytes, upgrades both Phaser Canvas textures and DOM chat avatars live.
 * If absent, falls back silently to pure-code holographic geometry with zero errors.
 */
export function ensureCustomAvatarsProbed() {
  if (avatarProbeStarted || typeof window === 'undefined') return;
  avatarProbeStarted = true;

  Object.entries(CUSTOM_AVATAR_BASENAMES).forEach(([kind, basename]) => {
    probeAvatarExtensions(kind, basename, 0);
  });
}

function buildImgBadgeHtml(visual, size) {
  const url = loadedAvatarUrls[visual.kind];
  if (!url) return createHologramSvg(visual, size);
  return `
    <span class="prom-holo-img-frame" style="
      width:${size}px;
      height:${size}px;
      border:1.5px solid ${visual.border};
      box-shadow:0 0 8px ${visual.glow}, inset 0 0 6px ${visual.glow};
    ">
      <img src="${url}" alt="${visual.kind}" />
    </span>
  `.trim();
}

function refreshDomAvatarSlots(kind) {
  if (typeof document === 'undefined') return;
  const visual = SPECIAL_PALETTES[kind];
  if (!visual || !loadedAvatarImages[kind]) return;

  document.querySelectorAll(`.prom-avatar-slot[data-avatar-kind="${kind}"]`).forEach((slot) => {
    const size = parseInt(slot.getAttribute('data-avatar-size') || '28', 10);
    slot.innerHTML = buildImgBadgeHtml(visual, size);
  });
}

/**
 * Single deterministic resolver used across Scene Entities, Speech Bubbles, and Chat Terminal.
 */
export function resolveEntityVisuals({ name = '', uniform = null, type = 'HUMAN' } = {}) {
  const lower = String(name || '').toLowerCase();

  if (lower === 'system') {
    return SPECIAL_PALETTES.system;
  }
  if (lower.includes('captain') || lower.includes('david')) {
    return SPECIAL_PALETTES.captain;
  }
  if (lower.includes('godel') || lower.includes('gödel')) {
    return SPECIAL_PALETTES.godel;
  }
  if (lower.includes('neumann')) {
    return SPECIAL_PALETTES.neumann;
  }
  if (type === 'AGENT') {
    return SPECIAL_PALETTES.external_agent;
  }

  const preset = UNIFORMS_BY_ID[uniform] || UNIFORMS_BY_ID.science_ice;
  return {
    kind: 'officer',
    roleTag: 'OFFICER',
    uniformId: preset.id,
    primary: preset.primary,
    secondary: preset.secondary,
    border: preset.border,
    glow: preset.glow,
    hex: preset.hex,
    textureKey: `holo_${preset.id}`,
    avatarUrl: null
  };
}

/**
 * Render DOM avatar HTML: uses high-res circular holographic PNG if loaded,
 * otherwise renders pure-code geometric SVG fallback (and auto-upgrades if PNG finishes loading).
 */
export function createHologramAvatarHtml(visual, size = 28) {
  ensureCustomAvatarsProbed();
  const kind = visual.kind || 'officer';
  const inner =
    loadedAvatarImages[kind] && loadedAvatarUrls[kind]
      ? buildImgBadgeHtml(visual, size)
      : createHologramSvg(visual, size);

  return `<span class="prom-avatar-slot" data-avatar-kind="${kind}" data-avatar-size="${size}" style="display:inline-flex;align-items:center;justify-content:center;">${inner}</span>`;
}

/**
 * Pure-code SVG Holographic Portrait (used for Uniform selection & geometric fallback).
 */
export function createHologramSvg(visual, size = 32) {
  const stroke = visual.primary;
  const sub = visual.secondary || visual.primary;
  const glow = visual.glow || 'rgba(184,216,232,0.3)';
  const kind = visual.kind || 'officer';

  let innerArt = '';

  if (kind === 'godel') {
    innerArt = `
      <circle cx="24" cy="24" r="21" fill="none" stroke="${sub}" stroke-width="0.9" stroke-dasharray="92 18" opacity="0.78"/>
      <circle cx="24" cy="24" r="18" fill="none" stroke="${stroke}" stroke-width="0.5" opacity="0.35"/>
      <path d="M16 17 C16 11, 32 11, 32 17" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <path d="M17.5 14 C21 12.2, 27 12.2, 30.5 14" fill="none" stroke="${sub}" stroke-width="0.9"/>
      <path d="M16.5 17.5 C16.8 25, 20 29.5, 24 30 C28 29.5, 31.2 25, 31.5 17.5" fill="none" stroke="${stroke}" stroke-width="1.2"/>
      <circle cx="20.3" cy="20.2" r="3.1" fill="rgba(212,175,55,0.14)" stroke="${stroke}" stroke-width="1.35"/>
      <circle cx="27.7" cy="20.2" r="3.1" fill="rgba(212,175,55,0.14)" stroke="${stroke}" stroke-width="1.35"/>
      <line x1="23.4" y1="20.1" x2="24.6" y2="20.1" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="16.6" y1="19.6" x2="17.2" y2="20" stroke="${sub}" stroke-width="1"/>
      <line x1="30.8" y1="20" x2="31.4" y2="19.6" stroke="${sub}" stroke-width="1"/>
      <path d="M24 20.5 L23.5 24.2 L24.6 24.5" fill="none" stroke="${sub}" stroke-width="0.9"/>
      <line x1="21.8" y1="26.8" x2="26.2" y2="26.8" stroke="${stroke}" stroke-width="1"/>
      <path d="M12.5 39 C14.5 33, 18.5 31.2, 24 31.2 C29.5 31.2, 33.5 33, 35.5 39" fill="none" stroke="${stroke}" stroke-width="1.25"/>
      <path d="M20.5 31.5 L24 37.5 L27.5 31.5" fill="none" stroke="${sub}" stroke-width="1"/>
    `;
  } else if (kind === 'neumann') {
    innerArt = `
      <circle cx="24" cy="24" r="21" fill="none" stroke="${sub}" stroke-width="0.9" opacity="0.72"/>
      <ellipse cx="24" cy="24" rx="21" ry="8.5" transform="rotate(-24 24 24)" fill="none" stroke="${stroke}" stroke-width="0.65" opacity="0.45"/>
      <path d="M15.5 17.5 C15.2 10.8, 32.8 10.8, 32.5 17.5" fill="none" stroke="${stroke}" stroke-width="1.35"/>
      <path d="M16.5 14.8 C20.5 13.5, 25 14.2, 31.5 13.2" fill="none" stroke="${sub}" stroke-width="0.95"/>
      <path d="M15.8 17.5 C16 25.5, 19.2 30, 24 30.2 C28.8 30, 32 25.5, 32.2 17.5" fill="none" stroke="${stroke}" stroke-width="1.25"/>
      <path d="M18.2 18.8 Q20.4 17.9 22.3 18.8" fill="none" stroke="${stroke}" stroke-width="1.1"/>
      <path d="M25.7 18.8 Q27.6 17.9 29.8 18.8" fill="none" stroke="${stroke}" stroke-width="1.1"/>
      <circle cx="20.4" cy="20.5" r="1.05" fill="${stroke}"/>
      <circle cx="27.6" cy="20.5" r="1.05" fill="${stroke}"/>
      <path d="M24 20.5 L24 24.2" fill="none" stroke="${sub}" stroke-width="0.95"/>
      <path d="M21.4 26.5 Q24 27.6 26.6 26.5" fill="none" stroke="${stroke}" stroke-width="1.05"/>
      <path d="M12 39 C14 32.8, 18.5 31, 24 31 C29.5 31, 34 32.8, 36 39" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <path d="M20 31.2 L24 38.5 L28 31.2" fill="none" stroke="${sub}" stroke-width="1.05"/>
      <polygon points="24,32.2 22.9,34.4 24,38 25.1,34.4" fill="${stroke}" opacity="0.75"/>
    `;
  } else if (kind === 'captain') {
    innerArt = `
      <polygon points="24,3 42,13.5 42,34.5 24,45 6,34.5 6,13.5" fill="none" stroke="${sub}" stroke-width="0.95" opacity="0.8"/>
      <path d="M16.5 17 C16.5 10.8, 31.5 10.5, 31.5 17" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <path d="M17.2 13.8 C21.5 11.8, 27.5 12.2, 31 14.5" fill="none" stroke="${sub}" stroke-width="0.95"/>
      <path d="M16.8 17 C17.2 24.8, 20.2 29.2, 24 29.6 C27.8 29.2, 30.8 24.8, 31.2 17" fill="none" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="19" y1="20.2" x2="22" y2="20.2" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="26" y1="20.2" x2="29" y2="20.2" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="22" y1="26.2" x2="26" y2="26.2" stroke="${sub}" stroke-width="1"/>
      <path d="M19.5 29.5 L19.5 32.8 L28.5 32.8 L28.5 29.5" fill="none" stroke="${stroke}" stroke-width="1.1"/>
      <path d="M12.5 39 C15 33.5, 19 32.8, 24 32.8 C29 32.8, 33 33.5, 35.5 39" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <line x1="24" y1="32.8" x2="24" y2="39" stroke="${sub}" stroke-width="0.9"/>
    `;
  } else if (kind === 'system') {
    innerArt = `
      <circle cx="24" cy="24" r="19" fill="none" stroke="${stroke}" stroke-width="1" stroke-dasharray="4 3"/>
      <circle cx="24" cy="24" r="8" fill="none" stroke="${stroke}" stroke-width="1.2"/>
      <line x1="24" y1="9" x2="24" y2="15" stroke="${stroke}" stroke-width="1"/>
      <line x1="24" y1="33" x2="24" y2="39" stroke="${stroke}" stroke-width="1"/>
      <line x1="9" y1="24" x2="15" y2="24" stroke="${stroke}" stroke-width="1"/>
      <line x1="33" y1="24" x2="39" y2="24" stroke="${stroke}" stroke-width="1"/>
    `;
  } else if (kind === 'external_agent') {
    // Autonomous External Silicon Agent: Diamond logic core + orbital telemetry nodes
    innerArt = `
      <circle cx="24" cy="24" r="20.5" fill="none" stroke="${sub}" stroke-width="0.9" stroke-dasharray="6 3" opacity="0.8"/>
      <polygon points="24,9 37,24 24,39 11,24" fill="rgba(143,211,232,0.08)" stroke="${stroke}" stroke-width="1.3"/>
      <circle cx="24" cy="24" r="5.2" fill="none" stroke="${stroke}" stroke-width="1.25"/>
      <circle cx="24" cy="24" r="1.8" fill="${stroke}"/>
      <line x1="24" y1="14" x2="24" y2="18.8" stroke="${sub}" stroke-width="1"/>
      <line x1="24" y1="29.2" x2="24" y2="34" stroke="${sub}" stroke-width="1"/>
      <line x1="15.5" y1="24" x2="18.8" y2="24" stroke="${sub}" stroke-width="1"/>
      <line x1="29.2" y1="24" x2="32.5" y2="24" stroke="${sub}" stroke-width="1"/>
    `;
  } else {
    innerArt = `
      <circle cx="24" cy="24" r="20.5" fill="none" stroke="${sub}" stroke-width="0.9" opacity="0.7"/>
      <path d="M15.5 20 C15.5 11.5, 32.5 11.5, 32.5 20 C32.5 26, 28.8 29.5, 24 29.5 C19.2 29.5, 15.5 26, 15.5 20 Z" fill="rgba(255,255,255,0.03)" stroke="${stroke}" stroke-width="1.25"/>
      <path d="M17.2 18.5 Q24 21.2 30.8 18.5" fill="none" stroke="${stroke}" stroke-width="1.3"/>
      <path d="M18.2 22.2 Q24 24.2 29.8 22.2" fill="none" stroke="${sub}" stroke-width="0.85" opacity="0.8"/>
      <path d="M11.5 39 C14 33, 18.5 31, 24 31 C29.5 31, 34 33, 36.5 39" fill="none" stroke="${stroke}" stroke-width="1.35"/>
      <path d="M18.5 31.3 L21 38.5 M29.5 31.3 L27 38.5" fill="none" stroke="${sub}" stroke-width="1"/>
      <circle cx="24" cy="34.8" r="1.6" fill="${stroke}"/>
    `;
  }

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 0 6px ${glow}); overflow: visible;">
      <circle cx="24" cy="24" r="21" fill="rgba(6, 11, 18, 0.85)"/>
      ${innerArt}
    </svg>
  `.trim();
}

/**
 * Draw high-resolution custom PNG portrait into Phaser 96x96 CanvasTexture with
 * circular mask, holographic scanlines, and dedicated glowing outer reticle.
 */
function drawCanvasCustomImagePortrait(ctx, img, kind, primary, secondary) {
  const cx = 48;
  const cy = 48;
  const radius = 33;
  ctx.clearRect(0, 0, 96, 96);

  // Outer radial holographic glow
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 46);
  grad.addColorStop(0, `${primary}22`);
  grad.addColorStop(0.75, `${primary}28`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  // Circular masked cover-fit image
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = '#060b12';
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max((radius * 2) / iw, (radius * 2) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);

  // Subtle horizontal holographic scanlines over portrait
  ctx.fillStyle = 'rgba(220, 240, 255, 0.08)';
  for (let y = cy - radius; y < cy + radius; y += 3) {
    ctx.fillRect(cx - radius, y, radius * 2, 1);
  }

  // Subtle inner edge vignette
  const innerShade = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius);
  innerShade.addColorStop(0, 'rgba(0,0,0,0)');
  innerShade.addColorStop(1, 'rgba(4,8,14,0.52)');
  ctx.fillStyle = innerShade;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();

  // Glowing inner border + tactical outer reticle
  ctx.save();
  ctx.shadowColor = primary;
  ctx.shadowBlur = 9;
  ctx.strokeStyle = primary;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = secondary;
  ctx.lineWidth = 1.2;
  if (kind === 'captain') {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + Math.cos(angle) * 40;
      const py = cy + Math.sin(angle) * 40;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 39, -0.3, Math.PI * 1.65);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Pure-code geometric fallback portrait on Phaser 96x96 CanvasTexture.
 */
function drawCanvasGeometricPortrait(ctx, kind, primary, secondary) {
  const cx = 48;
  const cy = 48;
  ctx.clearRect(0, 0, 96, 96);

  const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, 44);
  grad.addColorStop(0, 'rgba(10, 16, 26, 0.92)');
  grad.addColorStop(0.62, 'rgba(8, 13, 21, 0.78)');
  grad.addColorStop(0.86, `${primary}24`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = primary;
  ctx.shadowBlur = 8;

  if (kind === 'godel') {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 37, -0.35, Math.PI * 1.75);
    ctx.stroke();

    ctx.strokeStyle = `${primary}66`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 32, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(33, 35);
    ctx.bezierCurveTo(33, 22, 63, 22, 63, 35);
    ctx.bezierCurveTo(62.5, 49, 56, 58, 48, 59);
    ctx.bezierCurveTo(40, 58, 33.5, 49, 33, 35);
    ctx.stroke();

    ctx.fillStyle = 'rgba(212, 175, 55, 0.16)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(41, 40, 6.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(55, 40, 6.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(47.1, 40);
    ctx.lineTo(48.9, 40);
    ctx.moveTo(33.5, 39);
    ctx.lineTo(34.9, 40);
    ctx.moveTo(61.1, 40);
    ctx.lineTo(62.5, 39);
    ctx.stroke();

    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(44, 52.5);
    ctx.lineTo(52, 52.5);
    ctx.moveTo(27, 75);
    ctx.bezierCurveTo(31, 64, 38, 61.5, 48, 61.5);
    ctx.bezierCurveTo(58, 61.5, 65, 64, 69, 75);
    ctx.moveTo(41.5, 62);
    ctx.lineTo(48, 73);
    ctx.lineTo(54.5, 62);
    ctx.stroke();
  } else if (kind === 'neumann') {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 37, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.42);
    ctx.strokeStyle = `${primary}88`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(32, 35);
    ctx.bezierCurveTo(31.5, 21.5, 64.5, 21.5, 64, 35);
    ctx.bezierCurveTo(63.8, 50, 57.5, 59, 48, 59.5);
    ctx.bezierCurveTo(38.5, 59, 32.2, 50, 32, 35);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(34, 29.5);
    ctx.quadraticCurveTo(46, 27, 62, 26.8);
    ctx.moveTo(37, 37.2);
    ctx.quadraticCurveTo(41, 35.5, 44.5, 37.2);
    ctx.moveTo(51.5, 37.2);
    ctx.quadraticCurveTo(55, 35.5, 59, 37.2);
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(41, 40.8, 2, 0, Math.PI * 2);
    ctx.arc(55, 40.8, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(43, 52);
    ctx.quadraticCurveTo(48, 54.2, 53, 52);
    ctx.stroke();

    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(26, 75);
    ctx.bezierCurveTo(30, 63.5, 38, 61, 48, 61);
    ctx.bezierCurveTo(58, 61, 66, 63.5, 70, 75);
    ctx.moveTo(40.5, 61.5);
    ctx.lineTo(48, 74.5);
    ctx.lineTo(55.5, 61.5);
    ctx.stroke();

    ctx.fillStyle = `${primary}cc`;
    ctx.beginPath();
    ctx.moveTo(48, 63.2);
    ctx.lineTo(45.8, 67.5);
    ctx.lineTo(48, 74);
    ctx.lineTo(50.2, 67.5);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'captain') {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2;
      const px = cx + Math.cos(angle) * 38;
      const py = cy + Math.sin(angle) * 38;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(33.5, 34.5);
    ctx.bezierCurveTo(33.5, 21.5, 62.5, 21, 62.5, 34.5);
    ctx.bezierCurveTo(62, 48.5, 56, 57.5, 48, 58);
    ctx.bezierCurveTo(40, 57.5, 34, 48.5, 33.5, 34.5);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(38.5, 40);
    ctx.lineTo(44, 40);
    ctx.moveTo(52, 40);
    ctx.lineTo(57.5, 40);
    ctx.moveTo(44, 51.5);
    ctx.lineTo(52, 51.5);
    ctx.moveTo(39.5, 58);
    ctx.lineTo(39.5, 64);
    ctx.lineTo(56.5, 64);
    ctx.lineTo(56.5, 58);
    ctx.moveTo(27, 75);
    ctx.bezierCurveTo(32, 65, 39, 64, 48, 64);
    ctx.bezierCurveTo(57, 64, 64, 65, 69, 75);
    ctx.stroke();
  } else if (kind === 'external_agent') {
    // Autonomous External Silicon Agent Canvas Hologram
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, 37, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = primary;
    ctx.fillStyle = 'rgba(143, 211, 232, 0.10)';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(cx, 18);
    ctx.lineTo(74, cy);
    ctx.lineTo(cx, 78);
    ctx.lineTo(22, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, 39, 15.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(35.5, 37);
    ctx.quadraticCurveTo(48, 42.5, 60.5, 37);
    ctx.moveTo(26, 74);
    ctx.bezierCurveTo(31, 63, 39, 60, 48, 60);
    ctx.bezierCurveTo(57, 60, 65, 63, 70, 74);
    ctx.stroke();

    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(48, 67.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function registerHologramTextures(scene) {
  ensureCustomAvatarsProbed();

  const specs = [
    SPECIAL_PALETTES.godel,
    SPECIAL_PALETTES.neumann,
    SPECIAL_PALETTES.captain,
    SPECIAL_PALETTES.external_agent,
    ...UNIFORM_PRESETS.map((u) => ({
      kind: 'officer',
      primary: u.primary,
      secondary: u.secondary,
      textureKey: `holo_${u.id}`
    }))
  ];

  for (const spec of specs) {
    let canvasTex = scene.textures.exists(spec.textureKey)
      ? scene.textures.get(spec.textureKey)
      : scene.textures.createCanvas(spec.textureKey, 96, 96);

    const customImg = loadedAvatarImages[spec.kind];
    if (customImg) {
      drawCanvasCustomImagePortrait(canvasTex.context, customImg, spec.kind, spec.primary, spec.secondary);
    } else {
      drawCanvasGeometricPortrait(canvasTex.context, spec.kind, spec.primary, spec.secondary);
    }
    canvasTex.refresh();
  }

  // Live-upgrade Phaser CanvasTextures if custom PNGs finish loading asynchronously
  const onCustomLoaded = (kind, img) => {
    if (!scene || !scene.textures) return;
    const spec = SPECIAL_PALETTES[kind];
    if (!spec || !scene.textures.exists(spec.textureKey)) return;
    const canvasTex = scene.textures.get(spec.textureKey);
    if (canvasTex && canvasTex.context) {
      drawCanvasCustomImagePortrait(canvasTex.context, img, spec.kind, spec.primary, spec.secondary);
      canvasTex.refresh();
    }
  };

  avatarLoadListeners.add(onCustomLoaded);
  scene.events.once('shutdown', () => {
    avatarLoadListeners.delete(onCustomLoaded);
  });
}
