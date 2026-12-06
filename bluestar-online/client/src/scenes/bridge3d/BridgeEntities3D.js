import * as THREE from 'three';
import { resolveEntityVisuals } from '../../utils/hologramAvatars.js';

const AVATAR_BASE_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/avatars/`;
const AVATAR_EXTS = ['jpg', 'png', 'jpeg', 'webp'];

const PORTRAIT_BASENAMES = {
  godel: 'godel',
  neumann: 'von_neumann',
  captain: 'david'
};

/**
 * Create a high-resolution J.A.R.V.I.S.-style holographic portrait texture (512x512).
 * Draws a stylized geometric hologram immediately and upgrades seamlessly once
 * <BASE_URL>assets/avatars/{godel,von_neumann,david}.{jpg,png,...} finishes decoding.
 */
function createHologramPortraitTexture(kind, primaryHexStr, secondaryHexStr) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const drawFallback = () => {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 235);
    grad.addColorStop(0, `${primaryHexStr}44`);
    grad.addColorStop(0.65, `${primaryHexStr}18`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 235, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = primaryHexStr;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 195, 0, Math.PI * 2);
    ctx.stroke();

    // Stylized silhouette fallback
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy - 28, 66, 0, Math.PI * 2);
    ctx.stroke();

    if (kind === 'godel') {
      // Iconic round spectacles
      ctx.beginPath();
      ctx.arc(cx - 26, cy - 28, 22, 0, Math.PI * 2);
      ctx.arc(cx + 26, cy - 28, 22, 0, Math.PI * 2);
      ctx.moveTo(cx - 4, cy - 28);
      ctx.lineTo(cx + 4, cy - 28);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx - 95, cy + 145);
    ctx.quadraticCurveTo(cx, cy + 52, cx + 95, cy + 145);
    ctx.stroke();

    // Scanlines
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 30; y < size - 30; y += 6) {
      ctx.fillRect(30, y, size - 60, 2);
    }

    texture.needsUpdate = true;
  };

  const drawPhotoHologram = (img) => {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const radius = 205;

    // 1. Draw cover-cropped portrait onto offscreen buffer for golden/silver hologram grading
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');

    octx.save();
    octx.beginPath();
    octx.arc(cx, cy, radius, 0, Math.PI * 2);
    octx.closePath();
    octx.clip();

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.max((radius * 2) / iw, (radius * 2) / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);

    // Holographic luminance & tint pass (Egyptian Gold for Gödel/Neumann, Starship Silver for David)
    const imgData = octx.getImageData(0, 0, size, size);
    const d = imgData.data;
    const tintColor = new THREE.Color(primaryHexStr);

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;

      const px = ((i / 4) % size) - cx;
      const py = Math.floor(i / 4 / size) - cy;
      const rNorm = Math.hypot(px, py) / radius;
      if (rNorm > 1) {
        d[i + 3] = 0;
        continue;
      }

      // Perceived luminance with crisp contrast boost
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      const contrasted = Math.min(1, Math.pow(lum, 0.88) * 1.18);

      // Blend subtle original detail with luminous holographic gold/silver tint
      d[i] = Math.min(255, Math.round((contrasted * tintColor.r * 0.86 + (d[i] / 255) * 0.22) * 255));
      d[i + 1] = Math.min(255, Math.round((contrasted * tintColor.g * 0.86 + (d[i + 1] / 255) * 0.22) * 255));
      d[i + 2] = Math.min(255, Math.round((contrasted * tintColor.b * 0.86 + (d[i + 2] / 255) * 0.22) * 255));

      // Scanline modulation + soft radial hologram feather
      const scan = Math.floor(py + cy) % 5 < 2 ? 0.82 : 1.0;
      const edgeFade = rNorm > 0.78 ? Math.max(0, 1 - (rNorm - 0.78) / 0.22) : 1.0;
      const holoAlpha = (0.58 + contrasted * 0.4) * scan * edgeFade;
      d[i + 3] = Math.round(holoAlpha * 255);
    }
    octx.putImageData(imgData, 0, 0);
    octx.restore();

    // Composite onto main canvas with glowing telemetry frame
    ctx.drawImage(off, 0, 0);

    ctx.save();
    ctx.shadowColor = primaryHexStr;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = primaryHexStr;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = secondaryHexStr;
    ctx.lineWidth = 3;
    ctx.setLineDash([28, 14]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    texture.needsUpdate = true;
  };

  drawFallback();

  // Probe custom image file across extensions using Vite BASE_URL
  const base = PORTRAIT_BASENAMES[kind];
  if (base && typeof window !== 'undefined') {
    const tryLoad = (idx) => {
      if (idx >= AVATAR_EXTS.length) return;
      const url = `${AVATAR_BASE_URL}${base}.${AVATAR_EXTS[idx]}`;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          drawPhotoHologram(img);
        } else {
          tryLoad(idx + 1);
        }
      };
      img.onerror = () => tryLoad(idx + 1);
      img.src = url;
    };
    tryLoad(0);
  }

  return texture;
}

/**
 * Build a 3D Entity Object3D based on role:
 * - Gödel & Von Neumann: J.A.R.V.I.S.-style Egyptian Gold floating hologram + 3 orbital data rings + golden beam
 * - Captain David: Cold Starship Silver holographic commander + hexagonal silver crown + silver beam
 * - Human Officer: 3D Uniformed Bridge Crewman in chosen 4-suit colorway
 * - External Agent: 3D Floating Cybernetic Octahedral Logic Core
 */
export function createEntity3D({ id, name, type = 'HUMAN', uniform = null, isSelf = false }, interactiveMeshes = []) {
  const visual = resolveEntityVisuals({ name, uniform, type });
  const group = new THREE.Group();
  const colorObj = new THREE.Color(visual.hex);

  const state = {
    group,
    visual,
    entityId: id,
    entityName: name,
    entityType: type,
    uniform,
    isSelf,
    targetX: 0,
    targetZ: 0,
    headingYaw: isSelf ? Math.PI : 0,
    speakFlash: 0,
    orbitalRings: [],
    billboardMesh: null,
    pointLight: null,
    bodyPivot: null,
    headAnchorY: 2.85
  };

  if (visual.kind === 'godel' || visual.kind === 'neumann') {
    // =======================================================================
    // EGYPTIAN GOLD J.A.R.V.I.S. FLOATING HOLOGRAPHIC PROJECTION
    // =======================================================================
    const goldHex = 0xd4af37;
    const brightGoldHex = 0xe5c158;

    // 1. Deck Hologram Projector Base Disc
    const emitterBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.96, 0.14, 24),
      new THREE.MeshStandardMaterial({ color: 0x161c24, metalness: 0.85, roughness: 0.25 })
    );
    emitterBase.position.y = 0.07;
    emitterBase.castShadow = true;
    group.add(emitterBase);

    const emitterLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 32),
      new THREE.MeshBasicMaterial({ color: brightGoldHex, transparent: true, opacity: 0.68 })
    );
    emitterLens.rotation.x = -Math.PI / 2;
    emitterLens.position.y = 0.145;
    group.add(emitterLens);

    // 2. Upward Golden Volumetric Projection Beam
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.58, 2.35, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: goldHex,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    beam.position.y = 1.3;
    group.add(beam);

    // 3. Floating Billboard Holographic Portrait (godel.jpg / von_neumann.jpg)
    const portraitTex = createHologramPortraitTexture(visual.kind, visual.primary, visual.secondary);
    const portraitMat = new THREE.MeshBasicMaterial({
      map: portraitTex,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const portraitPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), portraitMat);
    portraitPlane.position.y = 2.08;
    group.add(portraitPlane);
    state.billboardMesh = portraitPlane;

    // 4. Three 3D Counter-Rotating Egyptian-Gold J.A.R.V.I.S. Data Orbital Rings
    const orbitSpecs = [
      { r: 1.08, tube: 0.016, color: brightGoldHex, rx: 0.42, rz: 0.25, vx: 0.65, vy: 0.85 },
      { r: 1.28, tube: 0.012, color: goldHex, rx: -0.55, rz: -0.32, vx: -0.5, vy: 0.6 },
      { r: 1.46, tube: 0.011, color: brightGoldHex, rx: Math.PI / 2, rz: 0.12, vx: 0.18, vy: -0.75 }
    ];
    orbitSpecs.forEach((os, idx) => {
      const ringGroup = new THREE.Group();
      ringGroup.position.y = 2.08;
      ringGroup.rotation.set(os.rx, 0, os.rz);

      const torus = new THREE.Mesh(
        new THREE.TorusGeometry(os.r, os.tube, 10, 64, idx === 1 ? Math.PI * 1.55 : Math.PI * 2),
        new THREE.MeshBasicMaterial({
          color: os.color,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      ringGroup.add(torus);

      // Orbiting golden data node pip
      const nodePip = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055, 0),
        new THREE.MeshBasicMaterial({ color: 0xfff0b8 })
      );
      nodePip.position.set(os.r, 0, 0);
      ringGroup.add(nodePip);

      ringGroup.userData = { vx: os.vx, vy: os.vy };
      group.add(ringGroup);
      state.orbitalRings.push(ringGroup);
    });

    // 5. Egyptian Gold PointLight reflecting onto metallic floor
    const pLight = new THREE.PointLight(goldHex, 2.2, 8.5, 1.8);
    pLight.position.set(0, 1.8, 0);
    group.add(pLight);
    state.pointLight = pLight;
    state.headAnchorY = 3.25;

    // Invisible click/touch Raycast Hit Cylinder
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 3.2, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 1.6;
    hitMesh.userData = { interactType: 'AGENT', entityId: id, entityName: name, stateRef: state };
    group.add(hitMesh);
    interactiveMeshes.push(hitMesh);
  } else if (visual.kind === 'captain') {
    // =======================================================================
    // CAPTAIN DAVID — COLD STARSHIP SILVER 3D HOLOGRAPHIC COMMANDER
    // =======================================================================
    const silverHex = 0xdce4ec;
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);
    state.bodyPivot = bodyPivot;

    // Silver Deck Projector Ring & Soft Silver Upward Beam
    const baseDisc = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.76, 6),
      new THREE.MeshBasicMaterial({ color: silverHex, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.y = 0.02;
    group.add(baseDisc);

    const silverBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.52, 2.2, 6, 1, true),
      new THREE.MeshBasicMaterial({
        color: silverHex,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    silverBeam.position.y = 1.1;
    group.add(silverBeam);

    // Sculpted 3D Silver Synthetic Commander Figure
    const silverSuitMat = new THREE.MeshStandardMaterial({
      color: 0xc8d4e0,
      emissive: 0x4b5c6e,
      emissiveIntensity: 0.55,
      metalness: 0.88,
      roughness: 0.18,
      transparent: true,
      opacity: 0.92
    });

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.95, 8), silverSuitMat);
    legs.position.y = 0.52;
    bodyPivot.add(legs);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.78, 6), silverSuitMat);
    torso.position.y = 1.35;
    torso.castShadow = true;
    bodyPivot.add(torso);

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 2), silverSuitMat);
    head.position.y = 1.98;
    bodyPivot.add(head);

    // Glowing Silver Visor Slit
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.055, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    visor.position.set(0, 2.0, 0.17);
    bodyPivot.add(visor);

    // Counter-Rotating Hexagonal Silver Command Ring
    const cmdRingGroup = new THREE.Group();
    cmdRingGroup.position.y = 1.65;
    const cmdRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.015, 8, 6),
      new THREE.MeshBasicMaterial({ color: silverHex, transparent: true, opacity: 0.78 })
    );
    cmdRing.rotation.x = Math.PI / 2;
    cmdRingGroup.add(cmdRing);
    cmdRingGroup.userData = { vx: 0, vy: 0.7 };
    group.add(cmdRingGroup);
    state.orbitalRings.push(cmdRingGroup);

    const sLight = new THREE.PointLight(silverHex, 1.8, 7.5, 1.8);
    sLight.position.set(0, 1.9, 0);
    group.add(sLight);
    state.pointLight = sLight;
    state.headAnchorY = 2.65;

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 2.6, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 1.3;
    hitMesh.userData = { interactType: 'AGENT', entityId: id, entityName: name, stateRef: state };
    group.add(hitMesh);
    interactiveMeshes.push(hitMesh);
  } else if (visual.kind === 'external_agent') {
    // =======================================================================
    // EXTERNAL AUTONOMOUS SILICON AGENT (llms.txt type: "AGENT")
    // =======================================================================
    const coreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.48, 0),
      new THREE.MeshStandardMaterial({
        color: visual.hex,
        emissive: visual.hex,
        emissiveIntensity: 0.65,
        metalness: 0.7,
        roughness: 0.2,
        wireframe: false
      })
    );
    coreMesh.position.y = 1.55;
    group.add(coreMesh);

    const ringGroup = new THREE.Group();
    ringGroup.position.y = 1.55;
    const extRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.015, 8, 36),
      new THREE.MeshBasicMaterial({ color: visual.hex, transparent: true, opacity: 0.75 })
    );
    extRing.rotation.x = 0.6;
    ringGroup.add(extRing);
    ringGroup.userData = { vx: 0.5, vy: 0.9 };
    group.add(ringGroup);
    state.orbitalRings.push(ringGroup);
    state.headAnchorY = 2.45;
  } else {
    // =======================================================================
    // HUMAN BRIDGE OFFICER (4 SELECTABLE STARSHIP UNIFORMS)
    // =======================================================================
    const bodyPivot = new THREE.Group();
    bodyPivot.rotation.y = state.headingYaw;
    group.add(bodyPivot);
    state.bodyPivot = bodyPivot;

    // Ground Uniform Telemetry Ring
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.64, 32),
      new THREE.MeshBasicMaterial({
        color: colorObj,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelf ? 0.78 : 0.45
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.02;
    group.add(footRing);

    const suitMat = new THREE.MeshStandardMaterial({
      color: colorObj,
      metalness: 0.48,
      roughness: 0.36
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x111a26,
      metalness: 0.75,
      roughness: 0.32
    });
    const visorGlowMat = new THREE.MeshBasicMaterial({ color: colorObj });

    // Boots / Lower Suit
    const lowerBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.52, 6, 12), darkTrimMat);
    lowerBody.position.y = 0.46;
    lowerBody.castShadow = true;
    bodyPivot.add(lowerBody);

    // Uniform Torso Jacket
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.68, 12), suitMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    bodyPivot.add(torso);

    // Shoulder Pauldrons
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.34), suitMat);
    shoulders.position.y = 1.42;
    shoulders.castShadow = true;
    bodyPivot.add(shoulders);

    // Chest Division Core Light
    const chestCore = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), visorGlowMat);
    chestCore.position.set(0, 1.24, 0.27);
    bodyPivot.add(chestCore);

    // Helmet & Glowing Panoramic Visor (facing +Z of bodyPivot)
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), darkTrimMat);
    helmet.position.y = 1.74;
    helmet.castShadow = true;
    bodyPivot.add(helmet);

    const helmetCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      suitMat
    );
    helmetCrown.position.y = 1.74;
    bodyPivot.add(helmetCrown);

    const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.18), visorGlowMat);
    visorBand.position.set(0, 1.74, 0.16);
    bodyPivot.add(visorBand);

    if (isSelf) {
      const selfLight = new THREE.PointLight(colorObj, 1.1, 5.5, 1.8);
      selfLight.position.set(0, 1.6, 0);
      group.add(selfLight);
    }

    state.headAnchorY = 2.35;
  }

  return state;
}

/**
 * Trigger a luminous speaking / interaction flash on an AI hologram or officer.
 */
export function triggerEntityFlash(entityState) {
  if (!entityState) return;
  entityState.speakFlash = 1.0;
}

/**
 * Per-frame animation update for a 3D entity (levitation, orbital rings, billboard facing, speaking glow).
 */
export function updateEntity3D(entityState, elapsed, delta, camera) {
  if (!entityState || !entityState.group) return;

  const boost = 1 + entityState.speakFlash * 2.4;
  if (entityState.speakFlash > 0) {
    entityState.speakFlash = Math.max(0, entityState.speakFlash - delta * 1.4);
  }

  // Billboard portrait faces camera horizontally while gently levitating
  if (entityState.billboardMesh && camera) {
    const floatY = 2.08 + Math.sin(elapsed * 2.1 + (entityState.group.position.x || 0)) * 0.07;
    entityState.billboardMesh.position.y = floatY;
    entityState.billboardMesh.lookAt(camera.position.x, entityState.billboardMesh.getWorldPosition(_tmpVec).y, camera.position.z);
  }

  // Animate 3D J.A.R.V.I.S. / Command orbital rings
  entityState.orbitalRings.forEach((rg) => {
    rg.rotation.x += (rg.userData.vx || 0) * delta * boost;
    rg.rotation.y += (rg.userData.vy || 0) * delta * boost;
  });

  // Modulate hologram point light intensity when speaking
  if (entityState.pointLight) {
    const baseIntensity = entityState.visual.kind === 'captain' ? 1.8 : 2.2;
    entityState.pointLight.intensity = baseIntensity + entityState.speakFlash * 2.6;
  }
}

const _tmpVec = new THREE.Vector3();
