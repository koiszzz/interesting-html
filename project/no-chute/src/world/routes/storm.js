// Route 03: STORM AT SEA (Leading color: Storm Slate & Electric Cyan)
// Wired to updated storm_kit.glb (flat non-clipping carrier deck + Storm_EscortShip destroyers),
// churning whitecap ocean waves, wake foam trails, rocky skerries & lighthouse collider.
import * as THREE from 'three';
import { createDistantMountainRing, createCloudLayer, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';
import { cloneNamedPart, createInstancedPart } from '../../assets/asset-loader.js';

function _makeShipWakeTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);

  // Soft feathered twin-screw churning foam trails fading cleanly to 0 on all 4 edges
  for (let y = 0; y < 256; y += 2) {
    const t = y / 255;
    const vFade = Math.min(1, t / 0.14) * Math.pow(1 - t, 1.55);
    const halfSpread = 16 + t * 38;
    for (const dir of [-1, 1]) {
      const cx = 64 + dir * (6 + t * 22);
      const r = 10 + t * 18;
      const g = ctx.createRadialGradient(cx, y, 0, cx, y, r);
      g.addColorStop(0, `rgba(218,238,248,${0.32 * vFade})`);
      g.addColorStop(0.55, `rgba(176,214,230,${0.14 * vFade})`);
      g.addColorStop(1, 'rgba(160,204,222,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const mid = ctx.createRadialGradient(64, y, 0, 64, y, halfSpread);
    mid.addColorStop(0, `rgba(205,230,242,${0.22 * vFade})`);
    mid.addColorStop(0.6, `rgba(168,208,225,${0.08 * vFade})`);
    mid.addColorStop(1, 'rgba(160,204,222,0)');
    ctx.fillStyle = mid;
    ctx.beginPath();
    ctx.ellipse(64, y, halfSpread, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle scattered frothy sea-foam flecks inside the wake plume
  for (let i = 0; i < 240; i++) {
    const t = ((i * 73) % 240) / 240;
    const y = 8 + t * 238;
    const vFade = Math.min(1, t / 0.14) * Math.pow(1 - t, 1.4);
    const spread = 12 + t * 34;
    const x = 64 + Math.sin(i * 19.7) * spread;
    ctx.fillStyle = `rgba(235,248,255,${(0.18 + (i % 5) * 0.05) * vFade})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.0 + (i % 3) * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  return new THREE.CanvasTexture(c);
}

export function buildStormRoute({ group, world, textures, assets = {}, landingGear = null }) {
  const kit = assets.kit || null;
  const disposables = [];

  // 360° churning storm squall wall horizon + distant stormy sea-stack archipelagos (zero blank horizon!)
  const stormRing = createDistantMountainRing(3800, -60, '#2a3d4c', 1120, null, {
    mapTex: textures.stormHorizon,
    flatTop: true,
    noVertexTint: true,
    singleLayer: true,
    centerFactor: 0.44,
  });
  stormRing.position.z = -1000;
  group.add(stormRing);
  if (kit) {
    const dummyI = new THREE.Object3D();
    const islMats = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.25;
      const rad = i < 10 ? (1350 + (i % 3) * 320) : (2150 + (i % 4) * 260);
      dummyI.position.set(Math.cos(a) * rad, -2, -1000 + Math.sin(a) * rad);
      dummyI.rotation.set(0, i * 1.1, 0);
      dummyI.scale.set(1.3 + (i % 3) * 0.5, 1.0 + (i % 3) * 0.4, 1.25);
      dummyI.updateMatrix();
      islMats.push(dummyI.matrix.clone());
    }
    const islands = createInstancedPart(kit, 'Storm_HorizonIsland', islMats, { castShadow: false, receiveShadow: false });
    if (islands) group.add(islands);
  }

  // Multi-layer thunderclouds surrounding corridor & far max-glide horizon
  group.add(createCloudLayer(720, 42, 460, '#5a7387', textures.softCloud, 95));
  group.add(createCloudLayer(480, 36, 460, '#496175', textures.softCloud, 110));
  group.add(createCloudLayer(220, 34, 760, '#3a4e5e', textures.softCloud, 240));
  const farClouds = createCloudLayer(420, 32, 820, '#405668', textures.softCloud, 190);
  farClouds.position.z = -1450;
  group.add(farClouds);

  // Vast churning whitecap storm ocean fading seamlessly into stormy horizon fog
  const seaMat = new THREE.MeshStandardMaterial({
    map: textures.oceanWaves,
    bumpMap: textures.oceanBump,
    bumpScale: 1.4,
    roughness: 0.28,
    metalness: 0.24,
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, 0, -680);
  sea.receiveShadow = true;
  group.add(sea);

  // Branching 3D lightning bolt revealed in periodic flashes
  const boltGroup = new THREE.Group();
  const boltMat = new THREE.LineBasicMaterial({ color: '#e6f6ff', transparent: true, opacity: 0 });
  const boltPts = [];
  let bx = 26, by = 920, bz = -480;
  for (let i = 0; i < 16; i++) {
    boltPts.push(new THREE.Vector3(bx, by, bz));
    bx += (Math.random() - 0.5) * 28;
    by -= 58;
    bz += (Math.random() - 0.5) * 20;
    boltPts.push(new THREE.Vector3(bx, by, bz));
  }
  boltGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(boltPts), boltMat));
  group.add(boltGroup);

  // Rocky Lighthouse island with solid Jolt collider, surrounding skerries & rotating beam
  const lhX = -88, lhZ = -640;
  const lhGroup = new THREE.Group();
  lhGroup.position.set(lhX, 0, lhZ);
  const lhModel = cloneNamedPart(kit, 'Storm_Lighthouse');
  if (lhModel) {
    lhGroup.add(lhModel);
  } else {
    const rock = new THREE.Mesh(
      new THREE.ConeGeometry(28, 22, 8),
      new THREE.MeshStandardMaterial({ map: textures.fjordRock, color: '#2b3136', roughness: 0.92 })
    );
    rock.position.y = 9;
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 5.2, 42, 12),
      new THREE.MeshStandardMaterial({ color: '#d9d7d0', roughness: 0.72 })
    );
    tower.position.y = 35;
    lhGroup.add(rock, tower);
  }
  world.addStaticBox(lhX, 30, lhZ, 12, 32, 12, 0, 0, 0, 1, 'rock');

  // Blender-modeled jagged wave-battered basalt sea-stack skerries around lighthouse islet
  if (kit) {
    for (const [sx, sz, sr, ry] of [[-32, 18, 1.0, 0.4], [38, -14, 0.9, 1.8], [-24, -26, 0.85, 3.2], [22, 30, 0.95, 4.9]]) {
      const sk = cloneNamedPart(kit, 'Storm_SkerryRocks');
      if (sk) {
        sk.position.set(sx, 0, sz);
        sk.rotation.y = ry;
        sk.scale.setScalar(sr);
        lhGroup.add(sk);
      }
    }
  }

  const beamCanvas = document.createElement('canvas');
  beamCanvas.width = 64;
  beamCanvas.height = 128;
  const bctx = beamCanvas.getContext('2d');
  const bg = bctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0.0, 'rgba(255,244,185,0.0)');
  bg.addColorStop(0.85, 'rgba(255,244,185,0.32)');
  bg.addColorStop(1.0, 'rgba(255,244,185,0.75)');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, 64, 128);
  const beamTex = new THREE.CanvasTexture(beamCanvas);
  disposables.push(beamTex);

  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(22, 165, 24, 1, true),
    new THREE.MeshBasicMaterial({
      map: beamTex,
      color: '#fff4c2',
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  beam.rotation.z = -Math.PI * 0.5;
  beam.position.set(82, 58, 0);
  const beamPivot = new THREE.Group();
  beamPivot.add(beam);
  lhGroup.add(beamPivot);
  group.add(lhGroup);

  // Wake foam texture shared by carrier & escort destroyers
  const wakeTex = _makeShipWakeTex();
  disposables.push(wakeTex);
  const wakeMat = new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.42 });

  // Aircraft Carrier flight deck landing zone (y = 16.6 m, flat unobstructed bow!)
  const carrierZ = -960;
  const carrierGroup = new THREE.Group();
  carrierGroup.position.set(0, 0, carrierZ);

  const carrierModel = cloneNamedPart(kit, 'Storm_Carrier');
  if (carrierModel) {
    carrierGroup.add(carrierModel);
  } else {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(64, 1.2, 274),
      new THREE.MeshStandardMaterial({ map: textures.carrierDeck, roughness: 0.78, metalness: 0.22 })
    );
    deck.position.y = 16;
    carrierGroup.add(deck);
  }
  const carrierWake = new THREE.Mesh(new THREE.PlaneGeometry(78, 280), wakeMat);
  carrierWake.rotation.x = -Math.PI / 2;
  carrierWake.position.set(0, 0.22, 275);
  carrierGroup.add(carrierWake);

  world.addStaticBox(0, 16, carrierZ, 32, 0.6, 137, 0, 0, 0, 1, 'carrier');
  world.addStaticBox(26, 28, carrierZ - 22, 5.5, 12, 17, 0, 0, 0, 1, 'carrier_island');
  group.add(carrierGroup);

  // Flanking naval escort destroyers + far patrol silhouettes for max-glide vistas
  const escorts = [];
  const escortSpecs = [
    [-145, -820, 0.08, 0.5],
    [165, -1080, -0.06, 2.2],
    [-260, -1850, 0.14, 1.1],
    [290, -2350, -0.11, 3.4],
  ];
  for (const [ex, ez, ry, ph] of escortSpecs) {
    const eGroup = new THREE.Group();
    const ship = cloneNamedPart(kit, 'Storm_EscortShip');
    if (ship) {
      eGroup.add(ship);
      const eWake = new THREE.Mesh(new THREE.PlaneGeometry(24, 140), wakeMat);
      eWake.rotation.x = -Math.PI / 2;
      eWake.position.set(0, 0.18, 114);
      eGroup.add(eWake);
      eGroup.position.set(ex, 0, ez);
      eGroup.rotation.y = ry;
      group.add(eGroup);
      escorts.push({ group: eGroup, phase: ph });
    }
  }

  let nextFlash = 2.2;
  let flashLevel = 0;

  // Grounded natural coastal shelf + cushioned airbags (Escort aft deck, Lighthouse rock shelf, Carrier deck!)
  const eq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.08);
  world.addStaticBox(-142.8, 7.25, -792.6, 6.2, 0.4, 10.5, eq.x, eq.y, eq.z, eq.w, 'carrier');
  // Escort superstructure & hull collision box so flying into the bridge crashes!
  world.addStaticBox(-145, 9.0, -826, 5.4, 9.0, 20, eq.x, eq.y, eq.z, eq.w, 'carrier_island');
  world.addStaticBox(165, 9.0, -1080, 5.4, 9.0, 20, 0, 0, 0, 1, 'carrier_island');

  const escortGear = createLandingGearSet({
    x: -142.8,
    baseY: 7.65,
    z: -792.6,
    yaw: 0.08,
    cushionType: 'airbag',
    scale: 0.45,
    addBeacons: false,
  }, landingGear, world);
  group.add(escortGear.group);

  // Integrated coastal basalt rescue shelf built into Storm_Lighthouse at (-88+26, 16.5, -640-2)
  const lhShelfX = -62;
  const lhShelfZ = -642;
  world.addStaticBox(lhShelfX, 16.1, lhShelfZ, 11.5, 0.4, 11.5, 0, 0, 0, 1, 'pad');
  const lhGear = createLandingGearSet({
    x: lhShelfX,
    baseY: 16.5,
    z: lhShelfZ,
    cushionType: 'airbag',
    scale: 0.72,
  }, landingGear, world);
  group.add(lhGear.group);

  // Main Aircraft Carrier flight deck safety airbag
  const carrierGear = createLandingGearSet({
    x: 0,
    baseY: 16.6,
    z: carrierZ + 26,
    cushionType: 'airbag',
    scale: 0.88,
  }, landingGear, world);
  group.add(carrierGear.group);

  const tempPads = [escortGear, lhGear, carrierGear];
  const landingZones = [
    { id: 'escort_helipad', name: 'Escort Deck Airbag', kind: 'temp', x: -142.8, y: escortGear.topY, z: -792.6, halfW: 6.2, halfD: 9.5, cushionType: 'airbag', gearRef: escortGear },
    { id: 'lighthouse_pad', name: 'Lighthouse Shelf Airbag', kind: 'temp', x: lhShelfX, y: lhGear.topY, z: lhShelfZ, halfW: 10.5, halfD: 11.5, cushionType: 'airbag', gearRef: lhGear },
    { id: 'carrier_deck', name: 'Carrier Flight Deck', kind: 'main', x: 0, y: carrierGear.topY, z: carrierZ + 26, halfW: 14, halfD: 16, cushionType: 'airbag', gearRef: carrierGear },
  ];

  const lzApi = createLandingZoneAPI(
    landingZones,
    (x, y) => y < 4.5
  );

  return {
    id: 'storm',
    spawnPos: new THREE.Vector3(0, 980, 0),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(0, carrierGear.topY, carrierZ + 26),
    landingY: carrierGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x + 142.8) <= 6.8 && Math.abs(z + 792.6) <= 10.5) return escortGear.topY;
      if (Math.abs(x - lhShelfX) < 12 && Math.abs(z - lhShelfZ) < 12) return lhGear.topY;
      if (Math.abs(x) < 14 && Math.abs(z - (carrierZ + 26)) < 16) return carrierGear.topY;
      if (Math.abs(x) < 34 && Math.abs(z - carrierZ) < 138) return 16.6;
      return 0;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      out.set(Math.sin(routeTime * 0.9) * 14, Math.max(55, pilotPos.y - 8), Math.max(carrierZ + 80, pilotPos.z - 22));
    },
    constrainPilot(pos, vel) {
      // Wide sea boundary so ships & lighthouse genuinely collide!
      if (pos.x < -320) { pos.x = -320; if (vel.x < 0) vel.x *= -0.35; }
      if (pos.x > 320) { pos.x = 320; if (vel.x > 0) vel.x *= -0.35; }
    },
    getWindAt(pos, agl) {
      const updraft = agl > 260 ? Math.max(0, Math.sin(pos.z * 0.015) * 6.5) : 0;
      return { x: Math.sin(pos.y * 0.02) * 3.8, y: updraft, z: 0 };
    },
    update(dt, time) {
      beamPivot.rotation.y += dt * 0.85;

      textures.oceanWaves.offset.x = (time * 0.008) % 1;
      textures.oceanWaves.offset.y = (time * 0.032) % 1;
      textures.oceanBump.offset.copy(textures.oceanWaves.offset);

      for (const e of escorts) {
        e.group.position.y = Math.sin(time * 1.1 + e.phase) * 0.45;
        e.group.rotation.z = Math.sin(time * 0.85 + e.phase) * 0.028;
      }
      for (const p of tempPads) p.update(dt, time);

      nextFlash -= dt;
      if (nextFlash <= 0) {
        flashLevel = 1.0;
        nextFlash = 3.2 + Math.random() * 2.8;
        boltGroup.position.x = (Math.random() - 0.5) * 80;
        boltGroup.position.z = -Math.random() * 200;
      } else {
        flashLevel = Math.max(0, flashLevel - dt * 4.8);
      }
      boltMat.opacity = flashLevel;

      return {
        sprayVeil: 0,
        rain: 0.82,
        rainTint: '#b8dcf0',
        lightning: flashLevel,
        inWaterMute: false,
      };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
