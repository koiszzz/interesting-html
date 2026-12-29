// Route 01: FJORD AT SUNRISE (Leading color: Nordic Teal & Morning Gold)
// Fully wired to all 7 Batch 2 Blender GLB environment packs with anti-clipping placement,
// world-scaled rock/bump textures, enclosed back fjord headland & dense forest dressing.
import * as THREE from 'three';
import { createMeadowGrass } from '../grass.js';
import { createDistantMountainRing, createCloudLayer, createSculptedCliffMesh, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';
import { cloneNamedPart, createInstancedPart, addStaticMeshFromObject } from '../../assets/asset-loader.js';

function _makeWaterBumpTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const h =
        Math.sin(u * 4 + Math.cos(v * 3) * 0.8) * 0.35 +
        Math.sin(v * 8 - u * 2) * 0.28 +
        Math.cos(u * 11 + v * 7) * 0.2 +
        Math.sin(u * 19 - v * 13) * 0.12;
      const val = Math.max(0, Math.min(255, Math.round((h * 0.5 + 0.5) * 255)));
      const idx = (y * 256 + x) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 68);
  return tex;
}

function _makeWaterfallTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * 128;
    const w = 1.5 + (i % 5) * 1.4;
    const alpha = 0.22 + ((i * 37) % 100) / 170;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, `rgba(220,245,252,${alpha * 0.45})`);
    g.addColorStop(0.5, `rgba(240,252,255,${alpha})`);
    g.addColorStop(1, `rgba(215,242,250,${alpha * 0.45})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, (i * 19) % 256 - 90, w, 190);
    ctx.fillRect(x, ((i * 19) % 256) + 166, w, 120);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 2.8);
  return tex;
}

function _makeWaterfallAlphaMask() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#000000');
  g.addColorStop(0.14, '#ffffff');
  g.addColorStop(0.86, '#ffffff');
  g.addColorStop(1.0, '#666666');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}

function _makeWakeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(235,250,255,0.68)');
  g.addColorStop(0.35, 'rgba(215,244,250,0.42)');
  g.addColorStop(1, 'rgba(215,244,250,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(54, 0);
  ctx.lineTo(74, 0);
  ctx.lineTo(122, 256);
  ctx.lineTo(6, 256);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

function _makeDirtRoadTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7c6f59';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(165,152,126,0.28)' : 'rgba(72,62,48,0.28)';
    ctx.fillRect((i * 37) % 128, (i * 53) % 256, 3 + (i % 5), 4 + (i % 7));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildFjordRoute({ group, world, textures, quality, assets = {}, landingGear = null }) {
  const disposables = [];
  const landCenterZ = -1020;

  // Layered textured distant mountain rings & soft sunrise clouds across full 360° max-glide horizon
  const fjordRing = createDistantMountainRing(3800, -40, '#5a7a8f', 980, textures);
  fjordRing.position.z = -1000;
  group.add(fjordRing);
  group.add(createCloudLayer(680, 28, 420, '#fff3e3', textures.softCloud, 125));

  // Left sculpted organic cliff wall (~1000 m drop) extended deep past landing valley
  const cliffLeft = createSculptedCliffMesh(120, 1080, 2600, 28, 48, 1, textures.fjordRock, '#c4bfae', textures.fjordRockBump, 2.2);
  cliffLeft.position.set(-66, 490, -920);
  group.add(cliffLeft);
  world.addStaticBox(-102, 490, -920, 62, 540, 1300, 0, 0, 0, 1, 'rock');

  // Opposite sculpted fjord headland on the right extended deep past landing valley
  const cliffRight = createSculptedCliffMesh(140, 820, 2600, 24, 42, -1, textures.fjordRock, '#b5b8ab', textures.fjordRockBump, 2.2);
  cliffRight.position.set(170, 360, -920);
  group.add(cliffRight);
  world.addStaticBox(190, 360, -920, 62, 410, 1300, 0, 0, 0, 1, 'rock');

  // Enclosed rear fjord headland wall backed by deep alpine mountain plateau (zero thin paper wall!)
  const cliffBack = createSculptedCliffMesh(120, 560, 760, 16, 26, 1, textures.fjordRock, '#a6b1a8', textures.fjordRockBump, 1.8);
  cliffBack.rotation.y = -Math.PI / 2;
  cliffBack.position.set(30, 240, -1330);
  group.add(cliffBack);
  world.addStaticBox(30, 240, -1360, 380, 280, 32, 0, 0, 0, 1, 'rock');

  // Deep alpine highland backing cliffBack (-1420 -> -2950) so gliding over sees layered Norwegian peaks
  const highlandDeck = new THREE.Mesh(
    new THREE.BoxGeometry(2400, 120, 1600),
    new THREE.MeshStandardMaterial({
      map: textures.meadow,
      bumpMap: textures.meadowBump,
      bumpScale: 0.45,
      color: '#5f6f62',
      roughness: 0.94,
    })
  );
  highlandDeck.position.set(0, 140, -2180);
  group.add(highlandDeck);
  world.addStaticBox(0, 140, -2180, 1200, 60, 800, 0, 0, 0, 1, 'rock');

  if (assets.rockKit) {
    const dummyBg = new THREE.Object3D();
    const bgPeakMats = [];
    const bgCragMats = [];
    for (let i = 0; i < 12; i++) {
      const px = -680 + (i % 6) * 270 + Math.sin(i * 2.3) * 65;
      const pz = -1520 - Math.floor(i / 6) * 580 - (i % 3) * 140;
      dummyBg.position.set(px, 120, pz);
      dummyBg.rotation.y = i * 0.75;
      dummyBg.scale.set(2.4 + (i % 3) * 0.65, 2.2 + (i % 4) * 0.55, 2.3 + (i % 2) * 0.5);
      dummyBg.updateMatrix();
      bgPeakMats.push(dummyBg.matrix.clone());
    }
    for (let i = 0; i < 8; i++) {
      const cx = -760 + i * 220;
      const cz = -1880 - (i % 3) * 320;
      dummyBg.position.set(cx, 180, cz);
      dummyBg.rotation.y = i * 1.2;
      dummyBg.scale.set(2.6 + (i % 2) * 0.7, 2.0 + (i % 3) * 0.6, 2.4);
      dummyBg.updateMatrix();
      bgCragMats.push(dummyBg.matrix.clone());
    }
    const bgPeaks = createInstancedPart(assets.rockKit, 'Cliff_Buttress_Tall', bgPeakMats, { castShadow: false, receiveShadow: false });
    const bgCrags = createInstancedPart(assets.rockKit, 'Cliff_Overhang_Crag', bgCragMats, { castShadow: false, receiveShadow: false });
    if (bgPeaks) group.add(bgPeaks);
    if (bgCrags) group.add(bgCrags);
  }

  // Anti-clipping sculpted gneiss ledges, buttresses & overhangs from fjord_rock_kit.glb
  const ledges = [
    [-48, 760, -140, 18, 22, 85],
    [-44, 590, -290, 22, 26, 110],
    [-42, 410, -450, 26, 20, 95],
    [-44, 260, -610, 24, 18, 90],
  ];
  const fallbackLedgeMat = new THREE.MeshStandardMaterial({
    map: textures.fjordRock,
    bumpMap: textures.fjordRockBump,
    bumpScale: 1.5,
    color: '#a3a08e',
    roughness: 0.9,
  });

  if (assets.rockKit) {
    // Match visual rock scale to Jolt box bounds (local X: ±13.2, Y: ±11, Z: ±22.6)
    ledges.forEach(([x, y, z, w, h, d], idx) => {
      const ledge = cloneNamedPart(assets.rockKit, 'Cliff_Ledge_Hero');
      if (ledge) {
        ledge.position.set(x, y, z);
        ledge.scale.set(w / 26.4, h / 22.0, d / 45.2);
        ledge.rotation.y = (idx % 2 === 0 ? 0.04 : -0.05);
        group.add(ledge);
      }
      world.addStaticBox(x, y, z, w * 0.5, h * 0.5, d * 0.5, 0, 0, 0, 1, 'rock');
    });

    // Embedded vertical gneiss buttresses (placed back inside walls so inner faces stay clear of [-30, +125]!)
    const buttressSpecs = [
      [-76, 160, -180, 1.35, 2.2, 1.5, 0.14],
      [-55, 505, -260, 1.25, 1.6, 1.25, 0.04], // Solid rock backing anchor for portaledge!
      [-72, 410, -340, 1.4, 2.3, 1.5, -0.1],
      [-74, 120, -560, 1.5, 2.1, 1.6, 0.16],
      [-72, 260, -760, 1.45, 2.3, 1.5, -0.12],
      [174, 120, -280, 1.5, 2.3, 1.6, Math.PI - 0.14],
      [172, 200, -590, 1.6, 2.4, 1.7, Math.PI + 0.12],
      [170, 180, -880, 1.5, 2.2, 1.6, Math.PI - 0.1],
    ];
    for (const [bx, by, bz, sx, sy, sz, ry] of buttressSpecs) {
      const b = cloneNamedPart(assets.rockKit, 'Cliff_Buttress_Tall');
      if (b) {
        b.position.set(bx, by, bz);
        b.scale.set(sx, sy, sz);
        b.rotation.y = ry;
        group.add(b);
      }
    }

    // Jutting overhang crags embedded cleanly in wall shoulders
    const overhangSpecs = [
      [-60, 625, -245, 1.3, 1.2, 1.4, 0.05],
      [-58, 520, -402, 1.4, 1.25, 1.45, -0.08],
      [162, 430, -390, 1.5, 1.3, 1.5, Math.PI + 0.08],
      [166, 310, -680, 1.4, 1.25, 1.4, Math.PI - 0.1],
    ];
    for (const [ox, oy, oz, sx, sy, sz, ry] of overhangSpecs) {
      const ov = cloneNamedPart(assets.rockKit, 'Cliff_Overhang_Crag');
      if (ov) {
        ov.position.set(ox, oy, oz);
        ov.scale.set(sx, sy, sz);
        ov.rotation.y = ry;
        group.add(ov);
      }
    }

    // Grounded shoreline gneiss boulders framing the meadow-to-water transition
    for (let i = 0; i < 10; i++) {
      const bx = -135 + i * 29 + Math.sin(i * 2.4) * 8;
      if (Math.abs(bx - 8) < 16 || Math.abs(bx + 48) < 14 || Math.abs(bx - 56) < 14) continue;
      const shore = cloneNamedPart(assets.rockKit, 'Cliff_Overhang_Crag');
      if (shore) {
        shore.position.set(bx, -2.5, landCenterZ + 206 + (i % 2) * 3);
        shore.scale.set(0.62 + (i % 3) * 0.16, 0.24 + (i % 2) * 0.1, 0.45);
        shore.rotation.y = i * 1.1;
        group.add(shore);
      }
    }
  } else {
    for (const [x, y, z, w, h, d] of ledges) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fallbackLedgeMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      world.addStaticBox(x, y, z, w * 0.5, h * 0.5, d * 0.5, 0, 0, 0, 1, 'rock');
    }
  }

  // Amber hanging portaledge tent anchored flush onto the buttress rock face at x ≈ -36
  if (assets.portaledge) {
    const portaledge = assets.portaledge.clone(true);
    portaledge.position.set(-36.5, 558, -260);
    portaledge.scale.setScalar(1.65);
    group.add(portaledge);
    const lantern = new THREE.PointLight('#ffbf69', 6, 18, 2);
    lantern.position.set(-33.5, 560, -260);
    group.add(lantern);
  }

  // Layered cascading waterfall with scrolling frothy streaks & top alpha fade
  const wfTex = _makeWaterfallTexture();
  const wfAlpha = _makeWaterfallAlphaMask();
  disposables.push(wfTex, wfAlpha);
  const wfPos = new THREE.Vector3(-18, 390, -410);
  const waterfallMat = new THREE.MeshBasicMaterial({
    map: wfTex,
    alphaMap: wfAlpha,
    color: '#e5f8ff',
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waterfall = new THREE.Mesh(
    new THREE.CylinderGeometry(16, 26, 420, 16, 6, true, 0, Math.PI * 0.65),
    waterfallMat
  );
  waterfall.position.set(-22, 340, -410);
  waterfall.rotation.y = Math.PI * 0.34;
  group.add(waterfall);

  const mistMat = new THREE.MeshBasicMaterial({
    color: '#d8f1f7',
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wfMist = new THREE.Mesh(new THREE.CylinderGeometry(20, 38, 120, 12, 1, true), mistMat);
  wfMist.position.set(-22, 42, -410);
  group.add(wfMist);

  // Subtle rainbow arc emerging beyond the waterfall crossing!
  const rainbowCanvas = document.createElement('canvas');
  rainbowCanvas.width = 256;
  rainbowCanvas.height = 128;
  const rctx = rainbowCanvas.getContext('2d');
  const colors = ['rgba(255,140,80,0.38)', 'rgba(255,220,90,0.42)', 'rgba(120,235,140,0.40)', 'rgba(90,190,255,0.40)', 'rgba(160,120,255,0.28)'];
  colors.forEach((c, idx) => {
    rctx.strokeStyle = c;
    rctx.lineWidth = 8;
    rctx.beginPath();
    rctx.arc(128, 126, 98 - idx * 8, Math.PI, 0);
    rctx.stroke();
  });
  const rbTex = new THREE.CanvasTexture(rainbowCanvas);
  disposables.push(rbTex);
  const rainbow = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 70),
    new THREE.MeshBasicMaterial({ map: rbTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  rainbow.position.set(14, 240, -520);
  rainbow.rotation.y = -0.22;
  group.add(rainbow);

  // Sculpted organic stone arch spanning the valley (~205 m) + exact Jolt MeshShape collider
  const archX = 4, archY = 205, archZ = -630;
  const archVisual = cloneNamedPart(assets.stoneArch, 'Fjord_StoneArch');
  const archCol = cloneNamedPart(assets.stoneArch, 'Fjord_StoneArch_Col');
  if (archVisual) {
    archVisual.position.set(archX, archY, archZ);
    group.add(archVisual);
    if (archCol) {
      archCol.position.set(archX, archY, archZ);
      archCol.visible = false;
      addStaticMeshFromObject(world, archCol, 'rock', 0.55, 0.2);
    } else {
      world.addStaticBox(archX, archY + 34, archZ, 33, 7, 13, 0, 0, 0, 1, 'rock');
      for (const s of [-1, 1]) {
        world.addStaticBox(archX + s * 30, archY - 22, archZ, 10, 60, 16, 0, 0, 0, 1, 'rock');
      }
    }
  } else {
    const archBridge = new THREE.Mesh(new THREE.BoxGeometry(66, 14, 26), fallbackLedgeMat);
    archBridge.position.set(archX, archY + 34, archZ);
    group.add(archBridge);
    world.addStaticBox(archX, archY + 34, archZ, 33, 7, 13, 0, 0, 0, 1, 'rock');
  }

  // Shimmering turquoise fjord water channel with textured wave bump ripples
  const waterBump = _makeWaterBumpTexture();
  disposables.push(waterBump);
  const waterMat = new THREE.MeshStandardMaterial({
    map: textures.oceanWaves,
    color: '#2d9cb0',
    roughness: 0.22,
    metalness: 0.22,
    bumpMap: waterBump,
    bumpScale: 0.65,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(-20, -1.2, -1000);
  water.receiveShadow = true;
  group.add(water);

  // Coastal fishing trawlers seated in water (Y = -1.15) with translucent V-foam wakes
  const wakeTex = _makeWakeTexture();
  disposables.push(wakeTex);
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const boats = [];
  for (let i = 0; i < 6; i++) {
    const bGroup = new THREE.Group();
    if (assets.fishingBoat) {
      const boat = assets.fishingBoat.clone(true);
      boat.scale.setScalar(1.35);
      bGroup.add(boat);
    } else {
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.4, 7.5),
        new THREE.MeshStandardMaterial({ color: '#ede9df', roughness: 0.65 })
      );
      bGroup.add(hull);
    }
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 28), wakeMat);
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(0, 0.04, 18.5);
    bGroup.add(wake);

    const bx = -22 + i * 20 + (i % 2) * 14;
    const bz = -360 - i * 74;
    bGroup.position.set(bx, -1.15, bz);
    bGroup.rotation.y = i % 2 === 0 ? 0.16 : -0.28;
    group.add(bGroup);
    boats.push({ group: bGroup, baseY: -1.15, phase: i * 1.3 });
  }

  // Landing meadow peninsula with high-res mottled grass + bump texture
  const meadowMat = new THREE.MeshStandardMaterial({
    map: textures.meadow,
    bumpMap: textures.meadowBump,
    bumpScale: 0.25,
    roughness: 0.94,
  });
  const meadow = new THREE.Mesh(new THREE.BoxGeometry(440, 4, 520), meadowMat);
  meadow.position.set(0, -2, landCenterZ - 50);
  meadow.receiveShadow = true;
  group.add(meadow);
  world.addStaticBox(0, -2, landCenterZ - 50, 220, 2, 260, 0, 0, 0, 1, 'meadow');

  // Subtle dirt village path leading from central pier past the meadow
  const roadTex = _makeDirtRoadTex();
  disposables.push(roadTex);
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 280),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 })
  );
  path.rotation.x = -Math.PI / 2;
  path.position.set(8, 0.03, landCenterZ + 68);
  path.receiveShadow = true;
  group.add(path);

  // Nordic village houses (track positions strictly so zero trees ever clip through houses!)
  const housePositions = [];
  const houseVariants = ['House_Ochre', 'House_Slate', 'House_Timber'];
  for (let i = 0; i < 14; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const hx = side * (48 + (i % 4) * 18);
    const hz = landCenterZ - 95 + (i % 7) * 32;
    const hRot = side === -1 ? Math.PI * 0.46 + (i % 3) * 0.08 : -Math.PI * 0.46 - (i % 3) * 0.08;
    housePositions.push({ x: hx, z: hz });

    const house = cloneNamedPart(assets.villageKit, houseVariants[i % houseVariants.length]);
    if (house) {
      house.position.set(hx, 0, hz);
      house.rotation.y = hRot;
      house.scale.setScalar(0.95 + (i % 3) * 0.12);
      group.add(house);
    } else {
      const h = new THREE.Mesh(
        new THREE.BoxGeometry(9, 6.2, 7.5),
        new THREE.MeshStandardMaterial({ map: textures.fjordRock, color: '#8c5b3e', roughness: 0.82 })
      );
      h.position.set(hx, 3.1, hz);
      group.add(h);
    }
  }

  // 3 shoreline wooden piers extending into the fjord channel + 2 moored boats
  if (assets.villageKit) {
    for (const px of [-48, 8, 56]) {
      const pier = cloneNamedPart(assets.villageKit, 'Wooden_Pier');
      if (pier) {
        pier.position.set(px, -1.08, landCenterZ + 216);
        pier.scale.setScalar(1.25);
        group.add(pier);
      }
    }
    if (assets.fishingBoat) {
      for (const [mx, mz, ry, ph] of [[17, landCenterZ + 216, 0.06, 2.7], [-39, landCenterZ + 218, -0.08, 4.1]]) {
        const moored = assets.fishingBoat.clone(true);
        moored.position.set(mx, -1.12, mz);
        moored.rotation.y = ry;
        moored.scale.setScalar(1.25);
        group.add(moored);
        boats.push({ group: moored, baseY: -1.12, phase: ph, moored: true });
      }
    }

    // Perimeter meadow fences framing the landing pasture
    const fenceMats = [];
    const dummy = new THREE.Object3D();
    for (const side of [-1, 1]) {
      for (let z = landCenterZ - 98; z <= landCenterZ + 92; z += 4.2) {
        dummy.position.set(side * 40, 0, z);
        dummy.rotation.set(0, Math.PI * 0.5, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        fenceMats.push(dummy.matrix.clone());
      }
    }
    const fences = createInstancedPart(assets.villageKit, 'Meadow_Fence', fenceMats);
    if (fences) group.add(fences);
  }

  // Grazing & standing sheep from fjord_sheep.glb
  if (assets.sheep) {
    const dummy = new THREE.Object3D();
    const standMats = [];
    const grazeMats = [];
    for (let i = 0; i < 24; i++) {
      const sx = -32 + (i % 6) * 12.2 + Math.sin(i * 3.1) * 3.0;
      const sz = landCenterZ - 48 + Math.floor(i / 6) * 22 + Math.cos(i * 2.4) * 3.0;
      if (Math.abs(sx - 8) < 5.5) continue; // Keep off central village path
      dummy.position.set(sx, 0, sz);
      dummy.rotation.set(0, i * 1.15, 0);
      dummy.scale.setScalar(1.15 + (i % 3) * 0.08);
      dummy.updateMatrix();
      if (i % 2 === 0) standMats.push(dummy.matrix.clone());
      else grazeMats.push(dummy.matrix.clone());
    }
    const sStand = createInstancedPart(assets.sheep, 'Sheep_Standing', standMats);
    const sGraze = createInstancedPart(assets.sheep, 'Sheep_Grazing', grazeMats);
    if (sStand) group.add(sStand);
    if (sGraze) group.add(sGraze);
  }

  // Dense multi-primitive instanced Pine_Tall, Pine_Medium, Meadow_Birch (strict house clearance!)
  if (assets.foliageKit) {
    const dummy = new THREE.Object3D();
    const tallMats = [];
    const medMats = [];
    const birchMats = [];
    const targetTrees = quality === 'low' ? 95 : 220;

    for (let i = 0; i < targetTrees * 2 && (tallMats.length + medMats.length + birchMats.length) < targetTrees; i++) {
      let tx, tz;
      if (i % 3 === 0) {
        // Rear hillside forest belt closing the valley behind the village
        tx = -165 + ((i * 53) % 330);
        tz = landCenterZ - 145 - ((i * 31) % 140);
      } else {
        const side = i % 2 === 0 ? -1 : 1;
        tx = side * (46 + ((i * 29) % 130));
        tz = landCenterZ - 150 + ((i * 37) % 335);
      }
      // Guarantee >= 14.5m clearance from every Nordic house!
      let overlapsHouse = false;
      for (const h of housePositions) {
        if (Math.hypot(tx - h.x, tz - h.z) < 14.5) { overlapsHouse = true; break; }
      }
      if (overlapsHouse || Math.abs(tx - 8) < 6) continue;

      const sc = 0.85 + (i % 5) * 0.12;
      dummy.position.set(tx, 0, tz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      if (i % 5 === 0) birchMats.push(dummy.matrix.clone());
      else if (i % 2 === 0) tallMats.push(dummy.matrix.clone());
      else medMats.push(dummy.matrix.clone());
    }
    const pTall = createInstancedPart(assets.foliageKit, 'Pine_Tall', tallMats);
    const pMed = createInstancedPart(assets.foliageKit, 'Pine_Medium', medMats);
    const pBirch = createInstancedPart(assets.foliageKit, 'Meadow_Birch', birchMats);
    if (pTall) group.add(pTall);
    if (pMed) group.add(pMed);
    if (pBirch) group.add(pBirch);

    // Cliff tuft shrubs perched cleanly atop ledges & stone arch crown
    const tuftMats = [];
    for (const [lx, ly, lz, lw, lh, ld] of ledges) {
      for (let j = 0; j < 4; j++) {
        dummy.position.set(
          lx + (j - 1.5) * (lw * 0.18),
          ly + lh * 0.42,
          lz + (j % 2 === 0 ? -1 : 1) * (ld * 0.22)
        );
        dummy.rotation.set(0, j * 1.4, 0);
        dummy.scale.setScalar(1.3 + (j % 3) * 0.35);
        dummy.updateMatrix();
        tuftMats.push(dummy.matrix.clone());
      }
    }
    for (let j = 0; j < 8; j++) {
      dummy.position.set(archX - 24 + j * 7, archY + 62 + Math.sin(j * 0.8) * 3, archZ + (j % 2 === 0 ? -4 : 4));
      dummy.rotation.set(0, j * 0.9, 0);
      dummy.scale.setScalar(1.4 + (j % 3) * 0.3);
      dummy.updateMatrix();
      tuftMats.push(dummy.matrix.clone());
    }
    const tufts = createInstancedPart(assets.foliageKit, 'Cliff_Tuft', tuftMats);
    if (tufts) group.add(tufts);
  }

  // 5-density moving grass field around landing zone
  const grass = createMeadowGrass(0, 0, landCenterZ, 96, quality);
  group.add(grass.mesh);

  // Natural grounded Blender LZs: Fjord_CliffTerrace, Fjord_TimberWharf + Cushioned Gear Sets!
  const cliffTerrace = cloneNamedPart(assets.rockKit, 'Fjord_CliffTerrace');
  if (cliffTerrace) {
    cliffTerrace.position.set(-26, 420, -485);
    group.add(cliffTerrace);
  }
  world.addStaticBox(-26, 372, -485, 16, 48, 28, 0, 0, 0, 1, 'rock');

  const timberWharf = cloneNamedPart(assets.rockKit, 'Fjord_TimberWharf');
  if (timberWharf) {
    timberWharf.position.set(60, 0, -715);
    group.add(timberWharf);
  }
  world.addStaticBox(60, -1.6, -715, 18, 2.4, 24, 0, 0, 0, 1, 'carrier');

  const cliffGear = createLandingGearSet({
    x: -26,
    baseY: 420,
    z: -485,
    cushionType: 'airbag',
    scale: 0.78,
  }, landingGear, world);
  group.add(cliffGear.group);

  const wharfGear = createLandingGearSet({
    x: 60,
    baseY: 0.8,
    z: -715,
    cushionType: 'airbag',
    scale: 0.85,
  }, landingGear, world);
  group.add(wharfGear.group);

  const meadowGear = createLandingGearSet({
    x: 0,
    baseY: 0,
    z: landCenterZ,
    cushionType: 'net',
    scale: 1.0,
  }, landingGear, world);
  group.add(meadowGear.group);

  const tempPads = [cliffGear, wharfGear, meadowGear];
  const landingZones = [
    { id: 'cliff_shelf', name: 'Alpine Cliff Terrace', kind: 'temp', x: -26, y: cliffGear.topY, z: -485, halfW: 12, halfD: 15, cushionType: 'airbag', gearRef: cliffGear },
    { id: 'sandbar_quay', name: 'Fjord Timber Wharf', kind: 'temp', x: 60, y: wharfGear.topY, z: -715, halfW: 13, halfD: 16, cushionType: 'airbag', gearRef: wharfGear },
    { id: 'village_meadow', name: 'Village Catch Net', kind: 'main', x: 0, y: meadowGear.topY, z: landCenterZ, halfW: 16, halfD: 16, cushionType: 'net', gearRef: meadowGear },
  ];
  const lzApi = createLandingZoneAPI(
    landingZones,
    (x, y, z) => y < -0.5 && !(z < landCenterZ + 205 && Math.abs(x) < 215)
  );

  return {
    id: 'fjord',
    spawnPos: new THREE.Vector3(0, 920, 0),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(0, meadowGear.topY, landCenterZ),
    landingY: meadowGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x + 26) <= 12 && Math.abs(z + 485) <= 15) return cliffGear.topY;
      if (Math.abs(x - 60) <= 13 && Math.abs(z + 715) <= 16) return wharfGear.topY;
      if (Math.abs(x) <= 16 && Math.abs(z - landCenterZ) <= 16) return meadowGear.topY;
      if (z < landCenterZ + 205 && Math.abs(x) < 215) return 0;
      return -1.2;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      const z = Math.max(landCenterZ + 90, pilotPos.z - 22);
      const x = Math.abs(z - wfPos.z) < 95 ? 10 : Math.sin(routeTime * 0.45) * 8;
      const y = Math.max(48, pilotPos.y - 9);
      out.set(x, y, z);
    },
    constrainPilot(pos, vel) {
      // Wide outer boundary so real cliff walls & stone arch trigger collision!
      if (pos.x < -120) { pos.x = -120; if (vel.x < 0) vel.x *= -0.45; }
      if (pos.x > 220) { pos.x = 220; if (vel.x > 0) vel.x *= -0.45; }
    },
    getWindAt() {
      return null;
    },
    update(dt, time, pilotPos, canopyPos, propPos, propActive, footPos) {
      waterBump.offset.x = (time * 0.012) % 1;
      waterBump.offset.y = (time * 0.022) % 1;
      wfTex.offset.y = (time * 0.65) % 1;

      for (let i = 0; i < boats.length; i++) {
        const b = boats[i];
        b.group.position.y = b.baseY + Math.sin(time * 1.4 + b.phase) * 0.09;
        b.group.rotation.z = Math.sin(time * 0.9 + b.phase) * 0.03;
        if (!b.moored) {
          b.group.position.z += Math.sin(time * 0.25 + b.phase) * dt * 2.2;
        }
      }
      grass.update(dt, canopyPos, propPos, propActive, footPos);
      for (const p of tempPads) p.update(dt, time);

      const dx = pilotPos.x - wfPos.x;
      const dz = pilotPos.z - wfPos.z;
      const inWaterfall = Math.abs(dz) < 34 && Math.abs(dx) < 36 && pilotPos.y < 520 && pilotPos.y > 140;
      return {
        sprayVeil: inWaterfall ? Math.max(0, 1 - Math.abs(dz) / 34) * 0.82 : 0,
        rain: 0,
        lightning: 0,
        inWaterMute: inWaterfall,
      };
    },
    dispose() {
      grass.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
