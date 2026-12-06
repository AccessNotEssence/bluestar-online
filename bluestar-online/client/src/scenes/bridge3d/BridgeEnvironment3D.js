import * as THREE from 'three';

/**
 * Coordinate conversion constants between 2D server CIC space and 3D meter space:
 * Server Holotable (400, 310) === 3D World Origin (0, 0, 0)
 * 1 server unit = 0.05m (20 units = 1m)
 */
export const WORLD_SCALE = 0.05;
export const SERVER_ORIGIN_X = 400;
export const SERVER_ORIGIN_Y = 310;

export function serverToWorld(sx, sy) {
  return {
    x: (sx - SERVER_ORIGIN_X) * WORLD_SCALE,
    z: (sy - SERVER_ORIGIN_Y) * WORLD_SCALE
  };
}

export function worldToServer(wx, wz) {
  return {
    x: wx / WORLD_SCALE + SERVER_ORIGIN_X,
    y: wz / WORLD_SCALE + SERVER_ORIGIN_Y
  };
}

/**
 * Procedural PMREM environment map for crisp naval dark-steel & holographic reflections.
 */
export function createBridgeEnvironmentMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x04080e);

  const overheadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 16),
    new THREE.MeshBasicMaterial({ color: 0x456f88, side: THREE.DoubleSide })
  );
  overheadStrip.position.set(0, 15, 0);
  overheadStrip.rotation.x = Math.PI / 2;
  envScene.add(overheadStrip);

  const bowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 9),
    new THREE.MeshBasicMaterial({ color: 0x7ab4d1, side: THREE.DoubleSide })
  );
  bowGlow.position.set(0, 4, -22);
  envScene.add(bowGlow);

  const portAccent = new THREE.Mesh(
    new THREE.SphereGeometry(2.5, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x8c7028 })
  );
  portAccent.position.set(-12, 4, 0);
  envScene.add(portAccent);

  const stbdAccent = portAccent.clone();
  stbdAccent.position.set(12, 4, 0);
  envScene.add(stbdAccent);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT;
}

/**
 * Naval warship non-skid dark steel deck texture with rivets & recessed seams.
 */
function createNavalDeckTextures() {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  // Deep naval charcoal battleship gray base
  ctx.fillStyle = '#0d131b';
  ctx.fillRect(0, 0, size, size);

  const cell = size / 4;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      ctx.fillStyle = (gx + gy) % 2 === 0 ? '#111923' : '#0e151e';
      ctx.fillRect(gx * cell + 2, gy * cell + 2, cell - 4, cell - 4);

      // Subtle naval non-skid diamond tread hatch pattern
      ctx.strokeStyle = 'rgba(155, 185, 205, 0.045)';
      ctx.lineWidth = 1;
      for (let d = 8; d < cell - 8; d += 12) {
        ctx.beginPath();
        ctx.moveTo(gx * cell + d, gy * cell + 6);
        ctx.lineTo(gx * cell + d + 5, gy * cell + 11);
        ctx.stroke();
      }

      // Steel plate bevel edge
      ctx.strokeStyle = 'rgba(130, 168, 190, 0.16)';
      ctx.strokeRect(gx * cell + 3, gy * cell + 3, cell - 6, cell - 6);

      // Heavy naval corner & edge rivets
      ctx.fillStyle = 'rgba(175, 206, 224, 0.28)';
      const rOff = [10, cell / 2, cell - 12];
      rOff.forEach((rx) => {
        ctx.fillRect(gx * cell + rx, gy * cell + 8, 2.5, 2.5);
        ctx.fillRect(gx * cell + rx, (gy + 1) * cell - 10.5, 2.5, 2.5);
      });
    }
  }

  // Recessed dark weld seams
  ctx.strokeStyle = '#05080d';
  ctx.lineWidth = 3.5;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, size);
    ctx.moveTo(0, i * cell);
    ctx.lineTo(size, i * cell);
    ctx.stroke();
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#4e5864'; // Semi-matte naval non-skid steel with subtle sheen
  rctx.fillRect(0, 0, size, size);

  rctx.strokeStyle = '#d0d8e0';
  rctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    rctx.beginPath();
    rctx.moveTo(i * cell, 0);
    rctx.lineTo(i * cell, size);
    rctx.moveTo(0, i * cell);
    rctx.lineTo(size, i * cell);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(13, 8);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(13, 8);

  return { map, roughnessMap };
}

/**
 * Yellow-black diagonal naval hazard caution stripe texture.
 */
function createHazardStripeTexture(repeats = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#12161c';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#d49b2a';
  for (let x = -128; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x - 48, 128);
    ctx.lineTo(x - 64, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeats, 1);
  return tex;
}

/**
 * Emissive naval tactical radar & sonar console screen texture (zero light cost).
 */
function createRadarScreenTexture(accentHex = '#5fd4b8') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#040c14';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = 'rgba(120, 190, 215, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(4, 4, 248, 120);

  // Left circular polar radar scope
  const rcx = 68;
  const rcy = 64;
  [16, 32, 48].forEach((r) => {
    ctx.strokeStyle = `${accentHex}55`;
    ctx.beginPath();
    ctx.arc(rcx, rcy, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.moveTo(rcx - 50, rcy);
  ctx.lineTo(rcx + 50, rcy);
  ctx.moveTo(rcx, rcy - 50);
  ctx.lineTo(rcx, rcy + 50);
  ctx.stroke();

  // Radar sweep wedge & contact blips
  ctx.fillStyle = `${accentHex}44`;
  ctx.beginPath();
  ctx.moveTo(rcx, rcy);
  ctx.arc(rcx, rcy, 48, -0.8, -0.15);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = accentHex;
  ctx.fillRect(rcx + 18, rcy - 22, 4, 4);
  ctx.fillRect(rcx - 24, rcy + 14, 3, 3);

  // Right telemetry waveform bars
  for (let i = 0; i < 8; i++) {
    const bw = 35 + ((i * 29) % 72);
    ctx.fillStyle = i % 3 === 0 ? '#e5c158' : accentHex;
    ctx.fillRect(136, 18 + i * 12, bw, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial nebula cloud texture for deep space beyond Bow Viewport.
 */
function createNebulaTexture(innerRgba, midRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.45, midRgba);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Build a heavy riveted naval armored bulkhead wall with a watertight doorway cutout
 * and animated sliding blast door leaves + Red/Green status beacons on both sides.
 */
function buildWatertightBulkheadAndDoor({
  root,
  doorId,
  doorTitle,
  wallX,
  doorCenterZ = 2.0,
  doorWidth = 3.6,
  wallHeight = 5.4,
  armorMat,
  ribMat,
  hazardMat,
  interactiveMeshes
}) {
  const zMin = -10.3;
  const zMax = 16.9;
  const doorHalf = doorWidth / 2;
  const gapStart = doorCenterZ - doorHalf; // 0.2
  const gapEnd = doorCenterZ + doorHalf; // 3.8
  const doorHeight = 3.55;

  // 1. North Solid Armored Bulkhead Segment (zMin .. gapStart)
  const northLen = gapStart - zMin;
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(0.68, wallHeight, northLen), armorMat);
  northWall.position.set(wallX, wallHeight / 2, zMin + northLen / 2);
  northWall.castShadow = true;
  northWall.receiveShadow = true;
  root.add(northWall);

  // 2. South Solid Armored Bulkhead Segment (gapEnd .. zMax)
  const southLen = zMax - gapEnd;
  const southWall = new THREE.Mesh(new THREE.BoxGeometry(0.68, wallHeight, southLen), armorMat);
  southWall.position.set(wallX, wallHeight / 2, gapEnd + southLen / 2);
  southWall.castShadow = true;
  southWall.receiveShadow = true;
  root.add(southWall);

  // 3. Upper Transom Header Above Doorway (y: doorHeight .. wallHeight)
  const headerH = wallHeight - doorHeight;
  const headerWall = new THREE.Mesh(new THREE.BoxGeometry(0.76, headerH, doorWidth + 0.6), ribMat);
  headerWall.position.set(wallX, doorHeight + headerH / 2, doorCenterZ);
  root.add(headerWall);

  // Heavy Naval Door Jamb Pillars & Riveted Stiffeners along the Bulkhead
  [gapStart - 0.18, gapEnd + 0.18].forEach((jz) => {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.92, wallHeight, 0.36), ribMat);
    jamb.position.set(wallX, wallHeight / 2, jz);
    jamb.castShadow = true;
    root.add(jamb);
  });

  [-7.2, -3.5, 7.6, 11.8, 15.2].forEach((rz) => {
    const stiffener = new THREE.Mesh(new THREE.BoxGeometry(0.88, wallHeight, 0.32), ribMat);
    stiffener.position.set(wallX, wallHeight / 2, rz);
    root.add(stiffener);
  });

  // Yellow-Black Naval Caution Kickplate Stripes along both sides of Bulkhead & Threshold
  const hazardFloor = new THREE.Mesh(new THREE.PlaneGeometry(1.45, doorWidth + 0.4), hazardMat);
  hazardFloor.rotation.x = -Math.PI / 2;
  hazardFloor.position.set(wallX, 0.015, doorCenterZ);
  root.add(hazardFloor);

  [-0.36, 0.36].forEach((sideOffset) => {
    const nStripe = new THREE.Mesh(new THREE.PlaneGeometry(northLen - 0.4, 0.24), hazardMat);
    nStripe.position.set(wallX + sideOffset, 0.22, zMin + northLen / 2);
    nStripe.rotation.y = sideOffset > 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(nStripe);

    const sStripe = new THREE.Mesh(new THREE.PlaneGeometry(southLen - 0.4, 0.24), hazardMat);
    sStripe.position.set(wallX + sideOffset, 0.22, gapEnd + southLen / 2);
    sStripe.rotation.y = sideOffset > 0 ? Math.PI / 2 : -Math.PI / 2;
    root.add(sStripe);
  });

  // 4. Bi-Parting Heavy Metallic Watertight Sliding Door Leaves
  const leafSpan = doorWidth / 2 + 0.04;
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x1b2634,
    metalness: 0.85,
    roughness: 0.3
  });

  const buildDoorLeaf = (zOffsetSign) => {
    const leafGroup = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, doorHeight - 0.06, leafSpan), leafMat);
    plate.position.y = (doorHeight - 0.06) / 2;
    plate.castShadow = true;
    plate.receiveShadow = true;
    leafGroup.add(plate);

    // Horizontal armor rib & yellow-black caution band across door leaf
    const midBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, leafSpan - 0.08), hazardMat);
    midBand.position.y = 1.15;
    leafGroup.add(midBand);

    // Naval mechanical dogging wheel / locking bar near central seam
    const wheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.44, 12),
      ribMat
    );
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 1.65, -zOffsetSign * (leafSpan * 0.32));
    leafGroup.add(wheel);

    return leafGroup;
  };

  const foreLeaf = buildDoorLeaf(-1);
  const aftLeaf = buildDoorLeaf(1);
  const foreClosedZ = doorCenterZ - leafSpan / 2 + 0.01;
  const aftClosedZ = doorCenterZ + leafSpan / 2 - 0.01;
  foreLeaf.position.set(wallX, 0, foreClosedZ);
  aftLeaf.position.set(wallX, 0, aftClosedZ);
  root.add(foreLeaf);
  root.add(aftLeaf);

  // 5. Pure-Emissive Red / Green Status Beacons (visible from BOTH CIC and Interior Room!)
  const statusMat = new THREE.MeshBasicMaterial({ color: 0xef4444 }); // Starts CLOSED = Red
  const beaconBar = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.16, 2.2), statusMat);
  beaconBar.position.set(wallX, doorHeight + 0.32, doorCenterZ);
  root.add(beaconBar);

  // Side jamb status pips
  const jambPipFore = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.42, 0.09), statusMat);
  jambPipFore.position.set(wallX, 1.85, gapStart - 0.18);
  root.add(jambPipFore);

  const jambPipAft = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.42, 0.09), statusMat);
  jambPipAft.position.set(wallX, 1.85, gapEnd + 0.18);
  root.add(jambPipAft);

  const doorState = {
    id: doorId,
    title: doorTitle,
    x: wallX,
    z: doorCenterZ,
    gapStart,
    gapEnd,
    isOpen: false,
    openProgress: 0, // 0 = closed, 1 = fully open
    foreLeaf,
    aftLeaf,
    foreClosedZ,
    aftClosedZ,
    slideTravel: 1.68,
    statusMat
  };

  // 6. Invisible Raycaster Hit Box so clicking/tapping the Door toggles it
  const doorHit = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, doorHeight + 0.8, doorWidth + 0.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  doorHit.position.set(wallX, (doorHeight + 0.8) / 2, doorCenterZ);
  doorHit.userData = { interactType: 'DOOR', doorId, doorState };
  root.add(doorHit);
  interactiveMeshes.push(doorHit);

  return doorState;
}

/**
 * Build complete 3D BSV BlueStar-01 Naval Warship CIC, Enclosed Cryo-Bay,
 * Enclosed Airlock/Archive Room, and Interactive Watertight Doors (NO ceiling beams!).
 */
export function buildCicBridge3D(scene, interactiveMeshes = []) {
  const root = new THREE.Group();
  scene.add(root);

  const animated = {
    holoCoreMesh: null,
    holoInnerCore: null,
    holoRings: [],
    nebulaPlanes: [],
    dustPoints: null,
    starField: null,
    doors: {}
  };

  // =========================================================================
  // 1. LAPTOP-FRIENDLY CINEMATIC LIGHTING (1 Shadow Directional + 3 Soft Points)
  // =========================================================================
  const hemiLight = new THREE.HemisphereLight(0x93bdd4, 0x070c12, 0.68);
  root.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xd4ebf7, 1.05);
  keyLight.position.set(5, 22, 12);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 52;
  keyLight.shadow.camera.left = -26;
  keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 20;
  keyLight.shadow.camera.bottom = -20;
  keyLight.shadow.bias = -0.0005;
  root.add(keyLight);

  // Central CIC Holotable PointLight (no shadow)
  const holoLight = new THREE.PointLight(0x9ad4eb, 2.8, 19, 1.6);
  holoLight.position.set(0, 2.8, 0);
  root.add(holoLight);

  // Enclosed Port Cryo-Bay dedicated non-shadow room light
  const cryoRoomLight = new THREE.PointLight(0x7cc2e0, 2.2, 16, 1.5);
  cryoRoomLight.position.set(-18.6, 3.6, 2.0);
  root.add(cryoRoomLight);

  // Enclosed Starboard Airlock & Archive dedicated non-shadow room light
  const stbdRoomLight = new THREE.PointLight(0xd69b56, 2.0, 16, 1.5);
  stbdRoomLight.position.set(18.6, 3.6, 2.0);
  root.add(stbdRoomLight);

  // =========================================================================
  // 2. NAVAL DARK-SLATE NON-SKID METALLIC DECK & FLOOR MARKINGS
  // =========================================================================
  const { map: deckMap, roughnessMap: deckRough } = createNavalDeckTextures();
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckMap,
    roughnessMap: deckRough,
    bumpMap: deckRough,
    bumpScale: 0.016,
    color: 0x101822,
    metalness: 0.82,
    roughness: 0.28,
    envMapIntensity: 1.25
  });

  const deckMesh = new THREE.Mesh(new THREE.PlaneGeometry(52, 30), deckMat);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.position.set(0, 0, 3.5);
  deckMesh.receiveShadow = true;
  deckMesh.name = 'cic_deck_floor';
  root.add(deckMesh);

  const stripMat = new THREE.MeshBasicMaterial({ color: 0x9ac6dc, transparent: true, opacity: 0.52 });
  const goldInlayMat = new THREE.MeshBasicMaterial({ color: 0xd4af37, transparent: true, opacity: 0.52 });
  const silverInlayMat = new THREE.MeshBasicMaterial({ color: 0xdce4ec, transparent: true, opacity: 0.45 });
  const hazardTex = createHazardStripeTexture(10);
  const hazardMat = new THREE.MeshBasicMaterial({ map: hazardTex });

  const addFloorStrip = (w, l, x, z, mat = stripMat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    root.add(m);
  };

  // CIC Spine & Doorway Approach Guideways
  addFloorStrip(0.06, 5.2, -1.25, -6.2);
  addFloorStrip(0.06, 5.2, 1.25, -6.2);
  addFloorStrip(0.06, 9.5, -1.25, 9.8);
  addFloorStrip(0.06, 9.5, 1.25, 9.8);
  addFloorStrip(7.6, 0.06, -9.0, 0.9);
  addFloorStrip(7.6, 0.06, -9.0, 3.1);
  addFloorStrip(7.6, 0.06, 9.0, 0.9);
  addFloorStrip(7.6, 0.06, 9.0, 3.1);

  const addFloorRing = (innerR, outerR, x, z, mat, thetaStart = 0, thetaLen = Math.PI * 2) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 64, 1, thetaStart, thetaLen), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.014, z);
    root.add(ring);
  };

  addFloorRing(4.35, 4.43, 0, 0, stripMat);
  addFloorRing(1.85, 1.93, -7.25, -0.75, goldInlayMat);
  addFloorRing(1.85, 1.93, 7.25, 0.75, goldInlayMat);
  addFloorRing(7.0, 7.07, 0, 0, silverInlayMat, Math.PI * 0.22, Math.PI * 0.56);

  // =========================================================================
  // 3. OUTER HULL ARMORED BULKHEADS (ZERO OVERHEAD CEILING CROSSBEAMS!)
  // =========================================================================
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x0e1621,
    metalness: 0.78,
    roughness: 0.36
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x182536,
    metalness: 0.84,
    roughness: 0.28
  });
  const cyanEmissiveMat = new THREE.MeshBasicMaterial({ color: 0xb8e0f2 });
  const amberEmissiveMat = new THREE.MeshBasicMaterial({ color: 0xdba053 });

  const outerH = 5.6;

  // Aft Armored Bulkhead (z = +17.1)
  const aftWall = new THREE.Mesh(new THREE.BoxGeometry(50.2, outerH, 1.0), armorMat);
  aftWall.position.set(0, outerH / 2, 17.1);
  aftWall.receiveShadow = true;
  root.add(aftWall);

  // Aft Main Blast Hatch + Caution Kickplate
  const aftDoor = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.8, 0.35), ribMat);
  aftDoor.position.set(0, 1.9, 16.5);
  root.add(aftDoor);
  const aftCaution = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.26), hazardMat);
  aftCaution.position.set(0, 0.24, 16.31);
  aftCaution.rotation.y = Math.PI;
  root.add(aftCaution);

  // Far Port & Starboard Exterior Hull Walls (x = ±24.7)
  const portHull = new THREE.Mesh(new THREE.BoxGeometry(1.0, outerH, 28.0), armorMat);
  portHull.position.set(-24.7, outerH / 2, 3.4);
  root.add(portHull);

  const stbdHull = new THREE.Mesh(new THREE.BoxGeometry(1.0, outerH, 28.0), armorMat);
  stbdHull.position.set(24.7, outerH / 2, 3.4);
  root.add(stbdHull);

  // North Exterior Walls for Port Cryo-Bay & Starboard Archive Room (z = -10.3)
  const portNorthHull = new THREE.Mesh(new THREE.BoxGeometry(11.4, outerH, 1.0), armorMat);
  portNorthHull.position.set(-19.2, outerH / 2, -10.3);
  root.add(portNorthHull);

  const stbdNorthHull = new THREE.Mesh(new THREE.BoxGeometry(11.4, outerH, 1.0), armorMat);
  stbdNorthHull.position.set(19.2, outerH / 2, -10.3);
  root.add(stbdNorthHull);

  // =========================================================================
  // 4. ENCLOSING WATERTIGHT BULKHEADS & INTERACTIVE SLIDING DOORS (x = ±13.6)
  // =========================================================================
  const portDoorState = buildWatertightBulkheadAndDoor({
    root,
    doorId: 'door_port_cryo',
    doorTitle: 'CRYO-BAY DOOR',
    wallX: -13.6,
    doorCenterZ: 2.0,
    doorWidth: 3.6,
    wallHeight: 5.2,
    armorMat,
    ribMat,
    hazardMat,
    interactiveMeshes
  });
  animated.doors.door_port_cryo = portDoorState;

  const stbdDoorState = buildWatertightBulkheadAndDoor({
    root,
    doorId: 'door_stbd_airlock',
    doorTitle: 'AIRLOCK-ARCHIVE DOOR',
    wallX: 13.6,
    doorCenterZ: 2.0,
    doorWidth: 3.6,
    wallHeight: 5.2,
    armorMat,
    ribMat,
    hazardMat,
    interactiveMeshes
  });
  animated.doors.door_stbd_airlock = stbdDoorState;

  // =========================================================================
  // 5. MAIN CIC TACTICAL RADAR & FIRE-CONTROL CONSOLES (PURE EMISSIVE SCREENS)
  // =========================================================================
  const radarTexCyan = createRadarScreenTexture('#6ee7d8');
  const radarTexAmber = createRadarScreenTexture('#e5b458');
  const screenMatCyan = new THREE.MeshBasicMaterial({ map: radarTexCyan });
  const screenMatAmber = new THREE.MeshBasicMaterial({ map: radarTexAmber });

  const buildTacticalConsole = (x, z, rotY, screenMat) => {
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    cg.rotation.y = rotY;

    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.95, 1.15), ribMat);
    desk.position.y = 0.475;
    desk.castShadow = true;
    desk.receiveShadow = true;
    cg.add(desk);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.72, 0.65), armorMat);
    hood.position.set(0, 1.22, -0.18);
    hood.rotation.x = 0.35;
    cg.add(hood);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.58), screenMat);
    screen.position.set(0, 1.24, 0.17);
    screen.rotation.x = -0.35;
    cg.add(screen);

    const kick = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.16), hazardMat);
    kick.position.set(0, 0.14, 0.58);
    cg.add(kick);

    root.add(cg);
  };

  // Fore & Aft Naval CIC Tactical Radar Stations
  buildTacticalConsole(-9.2, -7.8, 0.22, screenMatCyan);
  buildTacticalConsole(9.2, -7.8, -0.22, screenMatAmber);
  buildTacticalConsole(-9.4, 12.2, Math.PI - 0.25, screenMatCyan);
  buildTacticalConsole(9.4, 12.2, Math.PI + 0.25, screenMatAmber);

  // =========================================================================
  // 6. UNOBSTRUCTED FORWARD DEEP-SPACE OBSERVATION VIEWPORT (z = -10.3)
  // =========================================================================
  const viewportSpan = 26.8; // Spans cleanly across the entire Main CIC (-13.4 .. +13.4)
  const viewportSill = new THREE.Mesh(new THREE.BoxGeometry(viewportSpan, 1.05, 1.3), ribMat);
  viewportSill.position.set(0, 0.525, -10.05);
  viewportSill.receiveShadow = true;
  root.add(viewportSill);

  const sillTrim = new THREE.Mesh(new THREE.BoxGeometry(viewportSpan - 0.4, 0.05, 0.08), cyanEmissiveMat);
  sillTrim.position.set(0, 1.06, -9.4);
  root.add(sillTrim);

  const viewportHeader = new THREE.Mesh(new THREE.BoxGeometry(viewportSpan, 0.65, 1.2), ribMat);
  viewportHeader.position.set(0, 6.1, -10.2);
  root.add(viewportHeader);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8cc4de,
    transparent: true,
    opacity: 0.09,
    roughness: 0.06,
    metalness: 0.1,
    reflectivity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const viewportGlass = new THREE.Mesh(new THREE.PlaneGeometry(viewportSpan - 0.4, 4.9), glassMat);
  viewportGlass.position.set(0, 3.55, -10.22);
  root.add(viewportGlass);

  // Slim Angled Naval Bridge Window Mullions
  [-8.8, -3.0, 3.0, 8.8].forEach((mx) => {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.0, 0.55), ribMat);
    mullion.position.set(mx, 3.55, -10.18);
    root.add(mullion);
  });

  // 3D Deep-Space Volumetric Starfield & Nebula Clouds
  const starCount = 2400;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const cIce = new THREE.Color(0xdcf0f9);
  const cBlue = new THREE.Color(0x7fb5d4);
  const cWarm = new THREE.Color(0xe5cfa0);

  for (let i = 0; i < starCount; i++) {
    const r = 38 + Math.random() * 145;
    const theta = (Math.random() - 0.5) * Math.PI * 1.65;
    const phi = (Math.random() - 0.22) * Math.PI * 0.68;

    starPositions[i * 3] = Math.sin(theta) * Math.cos(phi) * r;
    starPositions[i * 3 + 1] = Math.sin(phi) * r + 7;
    starPositions[i * 3 + 2] = -Math.cos(theta) * Math.cos(phi) * r - 14;

    const pick = i % 11 === 0 ? cWarm : i % 3 === 0 ? cBlue : cIce;
    const lum = 0.55 + Math.random() * 0.45;
    starColors[i * 3] = pick.r * lum;
    starColors[i * 3 + 1] = pick.g * lum;
    starColors[i * 3 + 2] = pick.b * lum;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starField = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false
    })
  );
  root.add(starField);
  animated.starField = starField;

  const nebTexCyan = createNebulaTexture('rgba(56, 118, 156, 0.34)', 'rgba(18, 48, 76, 0.14)');
  const nebTexDeep = createNebulaTexture('rgba(38, 78, 118, 0.28)', 'rgba(12, 26, 48, 0.10)');
  const nebTexAmber = createNebulaTexture('rgba(138, 98, 56, 0.15)', 'rgba(42, 30, 22, 0.05)');

  [
    { tex: nebTexCyan, x: -10, y: 6, z: -46, s: 44, speed: 0.014 },
    { tex: nebTexDeep, x: 13, y: 8, z: -54, s: 52, speed: -0.01 },
    { tex: nebTexCyan, x: 1, y: 3, z: -40, s: 32, speed: 0.018 },
    { tex: nebTexAmber, x: -20, y: 10, z: -58, s: 36, speed: -0.008 }
  ].forEach((ns) => {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(ns.s, ns.s * 0.62),
      new THREE.MeshBasicMaterial({
        map: ns.tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false
      })
    );
    plane.position.set(ns.x, ns.y, ns.z);
    plane.userData.rotSpeed = ns.speed;
    root.add(plane);
    animated.nebulaPlanes.push(plane);
  });

  // Subtle Ambient Micro-Dust Motes
  const dustCount = 160;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 38;
    dustPos[i * 3 + 1] = 0.4 + Math.random() * 4.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.35) * 22;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xb8d8e8,
      size: 0.06,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  root.add(dustPoints);
  animated.dustPoints = dustPoints;

  // =========================================================================
  // 7. CENTRAL LOGOS TACTICAL HOLOTABLE (0, 0, 0)
  // =========================================================================
  const holoGroup = new THREE.Group();
  root.add(holoGroup);

  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.95, 0.34, 8), armorMat);
  basePlinth.position.y = 0.17;
  basePlinth.castShadow = true;
  basePlinth.receiveShadow = true;
  holoGroup.add(basePlinth);

  const tableBody = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.55, 0.72, 8), ribMat);
  tableBody.position.y = 0.7;
  tableBody.castShadow = true;
  tableBody.receiveShadow = true;
  holoGroup.add(tableBody);

  const emitterWell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 1.6, 0.08, 32),
    new THREE.MeshBasicMaterial({ color: 0x8cc9e3, transparent: true, opacity: 0.42 })
  );
  emitterWell.position.y = 1.08;
  holoGroup.add(emitterWell);

  const emitterRim = new THREE.Mesh(
    new THREE.TorusGeometry(1.7, 0.04, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0xdcf0f9 })
  );
  emitterRim.rotation.x = Math.PI / 2;
  emitterRim.position.y = 1.09;
  holoGroup.add(emitterRim);

  const beamCone = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.64, 3.2, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x8cc9e3,
      transparent: true,
      opacity: 0.085,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  beamCone.position.y = 2.7;
  holoGroup.add(beamCone);

  const coreWire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.68, 1),
    new THREE.MeshBasicMaterial({ color: 0xdcf0f9, wireframe: true, transparent: true, opacity: 0.8 })
  );
  coreWire.position.y = 2.58;
  holoGroup.add(coreWire);
  animated.holoCoreMesh = coreWire;

  const innerSolid = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    new THREE.MeshBasicMaterial({ color: 0xb8e2f4, transparent: true, opacity: 0.68 })
  );
  innerSolid.position.y = 2.58;
  holoGroup.add(innerSolid);
  animated.holoInnerCore = innerSolid;

  [
    { r: 1.2, tube: 0.018, color: 0xdcf0f9, rx: 0.45, ry: 0, sx: 0.35, sy: 0.55 },
    { r: 1.52, tube: 0.014, color: 0x82b8d4, rx: -0.52, ry: 0.4, sx: -0.28, sy: 0.38 },
    { r: 1.84, tube: 0.014, color: 0xd4af37, rx: Math.PI / 2, ry: 0.18, sx: 0.08, sy: -0.42 }
  ].forEach((rc) => {
    const rMesh = new THREE.Mesh(
      new THREE.TorusGeometry(rc.r, rc.tube, 10, 64),
      new THREE.MeshBasicMaterial({ color: rc.color, transparent: true, opacity: 0.74 })
    );
    rMesh.position.y = 2.58;
    rMesh.rotation.set(rc.rx, rc.ry, 0);
    rMesh.userData = { sx: rc.sx, sy: rc.sy };
    holoGroup.add(rMesh);
    animated.holoRings.push(rMesh);
  });

  const holoHit = new THREE.Mesh(
    new THREE.CylinderGeometry(2.45, 2.65, 3.6, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  holoHit.position.y = 1.8;
  holoHit.userData = { interactType: 'HOLOTABLE' };
  holoGroup.add(holoHit);
  interactiveMeshes.push(holoHit);

  // =========================================================================
  // 8. ENCLOSED PORT COMPARTMENT: CRYO-BAY (x: -24.2 .. -13.6)
  // =========================================================================
  const cryoGroup = new THREE.Group();
  root.add(cryoGroup);

  const podGlassMat = new THREE.MeshStandardMaterial({
    color: 0xaad8ec,
    emissive: 0x4b89a8,
    emissiveIntensity: 0.9,
    metalness: 0.2,
    roughness: 0.15,
    transparent: true,
    opacity: 0.65
  });

  // 4 Hypersleep Stasis Pods arranged fore & aft inside the Cryo-Bay room
  [-6.2, -2.6, 6.6, 10.4].forEach((pz, idx) => {
    const pod = new THREE.Group();
    pod.position.set(-21.6, 0, pz);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.92, 1.95), ribMat);
    chassis.position.y = 0.46;
    chassis.receiveShadow = true;
    pod.add(chassis);

    const canopy = new THREE.Mesh(new THREE.CapsuleGeometry(0.64, 2.0, 8, 14), podGlassMat);
    canopy.rotation.z = Math.PI / 2;
    canopy.position.set(0.1, 1.02, 0);
    pod.add(canopy);

    const bioBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.52, 0.3),
      idx === 3 ? amberEmissiveMat : cyanEmissiveMat
    );
    bioBar.position.set(1.92, 0.88, 0);
    pod.add(bioBar);

    cryoGroup.add(pod);
  });

  // Central Medical Biometry Console facing the Cryo-Bay doorway
  buildTacticalConsole(-21.2, 2.0, Math.PI / 2, screenMatCyan);

  // Pure-emissive wall light strips inside Cryo-Bay (high FPS, zero extra light cost)
  [-6.0, 2.0, 10.0].forEach((lz) => {
    const wallLamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 0.16), cyanEmissiveMat);
    wallLamp.position.set(-24.1, 2.5, lz);
    cryoGroup.add(wallLamp);
  });

  // =========================================================================
  // 9. ENCLOSED STARBOARD COMPARTMENT: AIRLOCK & ARCHIVE VAULT (x: +13.6 .. +24.2)
  // =========================================================================
  const stbdRoom = new THREE.Group();
  root.add(stbdRoom);

  // North Wing: Illuminated Optical Data Archive Racks (clickable to open 40 Logs too!)
  [-7.2, -4.4, -1.6].forEach((rz) => {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.6, 1.9), ribMat);
    rack.position.set(22.4, 1.8, rz);
    stbdRoom.add(rack);

    // Emissive golden & cyan optical data blades
    for (let row = 0; row < 5; row++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.12, 1.4),
        row % 2 === 0 ? cyanEmissiveMat : amberEmissiveMat
      );
      blade.position.set(21.58, 0.8 + row * 0.58, rz);
      stbdRoom.add(blade);
    }
  });

  // Auxiliary Archive Reader Console inside Starboard Room
  buildTacticalConsole(18.2, -7.8, 0, screenMatAmber);

  // South/Center Wing: Heavy Exterior Decompression Airlock Hatch & EVA Lockers
  const outerAirlockHatch = new THREE.Mesh(new THREE.BoxGeometry(0.95, 4.0, 4.8), armorMat);
  outerAirlockHatch.position.set(23.8, 2.0, 2.0);
  stbdRoom.add(outerAirlockHatch);

  const airlockCaution = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 4.8), hazardMat);
  airlockCaution.rotation.x = -Math.PI / 2;
  airlockCaution.position.set(22.6, 0.015, 2.0);
  stbdRoom.add(airlockCaution);

  const hatchSealStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4.5), amberEmissiveMat);
  hatchSealStrip.position.set(23.28, 3.85, 2.0);
  stbdRoom.add(hatchSealStrip);

  // EVA Suit Prep Lockers along South wall of Airlock room
  [7.8, 10.6, 13.2].forEach((lz) => {
    const locker = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.2, 2.0), ribMat);
    locker.position.set(22.3, 1.6, lz);
    stbdRoom.add(locker);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.08), amberEmissiveMat);
    strip.position.set(21.42, 1.6, lz);
    stbdRoom.add(strip);
  });

  return {
    root,
    deckMesh,
    doors: animated.doors,
    toggleDoor(doorId) {
      const d = animated.doors[doorId];
      if (!d) return null;
      d.isOpen = !d.isOpen;
      // Red when closed/closing, Green when open!
      d.statusMat.color.setHex(d.isOpen ? 0x22c55e : 0xef4444);
      return d;
    },
    updateEnvironment(elapsed, delta) {
      if (animated.holoCoreMesh) {
        animated.holoCoreMesh.rotation.y = elapsed * 0.45;
        animated.holoCoreMesh.rotation.x = Math.sin(elapsed * 0.6) * 0.25;
        animated.holoCoreMesh.position.y = 2.58 + Math.sin(elapsed * 1.6) * 0.08;
      }
      if (animated.holoInnerCore) {
        animated.holoInnerCore.rotation.y = -elapsed * 0.9;
        animated.holoInnerCore.position.y = 2.58 + Math.sin(elapsed * 1.6) * 0.08;
      }
      animated.holoRings.forEach((r) => {
        r.rotation.x += r.userData.sx * delta;
        r.rotation.z += r.userData.sy * delta;
      });
      animated.nebulaPlanes.forEach((np) => {
        np.rotation.z += np.userData.rotSpeed * delta;
      });
      if (animated.starField) {
        animated.starField.rotation.y = elapsed * 0.004;
      }
      if (animated.dustPoints) {
        animated.dustPoints.rotation.y = elapsed * 0.015;
      }

      // Smoothly animate bi-parting naval watertight doors
      Object.values(animated.doors).forEach((d) => {
        const target = d.isOpen ? 1 : 0;
        if (Math.abs(d.openProgress - target) > 0.002) {
          const speed = 2.4 * delta;
          if (d.openProgress < target) d.openProgress = Math.min(1, d.openProgress + speed);
          else d.openProgress = Math.max(0, d.openProgress - speed);

          const offset = d.openProgress * d.slideTravel;
          d.foreLeaf.position.z = d.foreClosedZ - offset;
          d.aftLeaf.position.z = d.aftClosedZ + offset;
        }
      });
    }
  };
}

// Permanent static AABB colliders for walls, bulkhead segments, consoles & room equipment
const PERMANENT_BOXES_3D = [
  // Port Watertight Bulkhead Wall (North & South of doorway z = 0.2 .. 3.8)
  { minX: -14.05, maxX: -13.15, minZ: -10.5, maxZ: 0.2 },
  { minX: -14.05, maxX: -13.15, minZ: 3.8, maxZ: 17.2 },

  // Starboard Watertight Bulkhead Wall (North & South of doorway z = 0.2 .. 3.8)
  { minX: 13.15, maxX: 14.05, minZ: -10.5, maxZ: 0.2 },
  { minX: 13.15, maxX: 14.05, minZ: 3.8, maxZ: 17.2 },

  // Main CIC 4 Tactical Radar Consoles
  { minX: -10.9, maxX: -7.5, minZ: -8.6, maxZ: -7.0 },
  { minX: 7.5, maxX: 10.9, minZ: -8.6, maxZ: -7.0 },
  { minX: -11.1, maxX: -7.7, minZ: 11.4, maxZ: 13.0 },
  { minX: 7.7, maxX: 11.1, minZ: 11.4, maxZ: 13.0 },

  // Inside Port Cryo-Bay: 4 Stasis Pods + Medical Biometry Console
  { minX: -24.5, maxX: -19.5, minZ: -7.5, maxZ: -1.3 },
  { minX: -24.5, maxX: -19.5, minZ: 0.3, maxZ: 3.7 },
  { minX: -24.5, maxX: -19.5, minZ: 5.3, maxZ: 11.7 },

  // Inside Starboard Room: Archive Server Racks, Console, Outer Hatch & EVA Lockers
  { minX: 21.3, maxX: 24.5, minZ: -8.5, maxZ: -0.4 },
  { minX: 16.5, maxX: 19.9, minZ: -8.6, maxZ: -7.0 },
  { minX: 23.0, maxX: 24.5, minZ: -0.6, maxZ: 4.6 },
  { minX: 21.2, maxX: 24.5, minZ: 6.6, maxZ: 14.5 }
];

/**
 * Smooth sliding 3D collision solver with DYNAMIC Watertight Door state!
 * When a door is open (openProgress >= 0.68), its doorway threshold is completely passable!
 */
export function resolveDeckCollisions(nextX, nextZ, playerRadius = 0.62, doors = null) {
  let x = Math.max(-23.6, Math.min(23.6, nextX));
  let z = Math.max(-9.0, Math.min(15.9, nextZ));

  // 1. Central LOGOS Tactical Holotable (Circular push-out at (0,0), radius 2.75m)
  const holoMinDist = 2.75 + playerRadius;
  const distHolo = Math.hypot(x, z);
  if (distHolo < holoMinDist) {
    if (distHolo < 0.001) {
      z = holoMinDist;
    } else {
      const scale = holoMinDist / distHolo;
      x *= scale;
      z *= scale;
    }
  }

  // 2. Build active AABB list (permanent walls + any CLOSED watertight doors)
  const activeBoxes = [...PERMANENT_BOXES_3D];
  if (doors) {
    Object.values(doors).forEach((d) => {
      if (d.openProgress < 0.68) {
        activeBoxes.push({
          minX: d.x - 0.42,
          maxX: d.x + 0.42,
          minZ: d.gapStart - 0.05,
          maxZ: d.gapEnd + 0.05
        });
      }
    });
  } else {
    // Fallback if doors map not provided: treat closed
    activeBoxes.push({ minX: -14.02, maxX: -13.18, minZ: 0.15, maxZ: 3.85 });
    activeBoxes.push({ minX: 13.18, maxX: 14.02, minZ: 0.15, maxZ: 3.85 });
  }

  for (const box of activeBoxes) {
    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < playerRadius * playerRadius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = playerRadius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        const penLeft = Math.abs(x - box.minX);
        const penRight = Math.abs(box.maxX - x);
        const penTop = Math.abs(z - box.minZ);
        const penBot = Math.abs(z - box.maxZ);
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) x = box.minX - playerRadius;
        else if (minPen === penRight) x = box.maxX + playerRadius;
        else if (minPen === penTop) z = box.minZ - playerRadius;
        else z = box.maxZ + playerRadius;
      }
    }
  }

  return { x, z };
}
