// Route 02: CANYON AT NOON (Leading color: Warm Ochre Terracotta Sandstone)
// Anti-clipping canyon_kit.glb + textured desert floor, ballast/rails/sleepers,
// sealed mountain tunnel headwall, scattered boulders & solid truss bridge colliders.
import * as THREE from 'three';
import { createDistantMountainRing, createSculptedCliffMesh, createOrganicRockGeometry, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';
import { cloneNamedPart, createInstancedPart } from '../../assets/asset-loader.js';

function _makeBallastTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5c4b3f';
  ctx.fillRect(0, 0, 256, 512);
  // Crushed stone gravel ballast
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#786557' : i % 3 === 1 ? '#473a30' : '#8a735e';
    ctx.fillRect((i * 41) % 256, (i * 73) % 512, 3, 3);
  }
  // Dark timber sleepers
  ctx.fillStyle = '#33241a';
  for (let y = 0; y < 512; y += 24) {
    ctx.fillRect(48, y, 160, 8);
  }
  // Dual steel rails
  ctx.fillStyle = '#9aa1a8';
  ctx.fillRect(72, 0, 8, 512);
  ctx.fillRect(176, 0, 8, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 90);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCanyonRoute({ group, world, textures, assets = {}, landingGear = null }) {
  const kit = assets.kit || null;
  const disposables = [];
  const horizonRing = createDistantMountainRing(3800, -30, '#b86c46', 960, textures);
  horizonRing.position.z = -1000;
  group.add(horizonRing);

  // Monument Valley distant mesa massif & 360° horizon ring extending beyond max-glide distance!
  if (kit) {
    const dummyM = new THREE.Object3D();
    const distMesas = [];
    // Full 360° outer horizon mesas
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.15;
      const rad = 1680 + (i % 3) * 420;
      dummyM.position.set(Math.cos(a) * rad, -2, -1000 + Math.sin(a) * rad);
      dummyM.rotation.set(0, i * 0.9, 0);
      dummyM.scale.set(1.4 + (i % 3) * 0.45, 1.15 + (i % 4) * 0.38, 1.35);
      dummyM.updateMatrix();
      distMesas.push(dummyM.matrix.clone());
    }
    // Deep continuous sandstone mountain massif behind & flanking tunnelZ (-1480 -> -3100)
    for (let row = 0; row < 4; row++) {
      const rz = -1580 - row * 380;
      const cols = 7;
      for (let c = 0; c < cols; c++) {
        const cx = (c - (cols - 1) * 0.5) * (240 + row * 70) + Math.sin(row * 2.1 + c * 1.7) * 45;
        if (row === 0 && Math.abs(cx) < 160) continue; // Keep tunnel massif + summit mesa clean
        const hScale = 1.05 + ((row * 3 + c * 5) % 5) * 0.28 + (row === 1 ? 0.35 : 0);
        dummyM.position.set(cx, -2, rz + ((c % 2) * 90 - 45));
        dummyM.rotation.set(0, (c * 0.8 + row * 1.3), 0);
        dummyM.scale.set(1.65 + (c % 3) * 0.45, hScale, 1.55 + (row % 2) * 0.35);
        dummyM.updateMatrix();
        distMesas.push(dummyM.matrix.clone());
      }
    }
    const mesaRing = createInstancedPart(kit, 'Canyon_DistantMesa', distMesas, { castShadow: false, receiveShadow: false });
    if (mesaRing) group.add(mesaRing);
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.sandstone,
    bumpMap: textures.sandstoneBump,
    bumpScale: 1.8,
    color: '#e69f73',
    roughness: 0.9,
    metalness: 0.02,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.desertFloor,
    bumpMap: textures.desertFloorBump,
    bumpScale: 0.9,
    roughness: 0.94,
  });

  // Vast sun-baked canyon desert floor covering full max-glide radius (zero cut-off void!)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(7600, 4, 7600), floorMat);
  floor.position.set(0, -2, -1100);
  floor.receiveShadow = true;
  group.add(floor);
  world.addStaticBox(0, -2, -1100, 3800, 2, 3800, 0, 0, 0, 1, 'sandstone');

  // Sculpted stratified canyon walls extended deep past tunnelZ (-1180 ± 1600 -> +420..-2780)
  for (const s of [-1, 1]) {
    const wall = createSculptedCliffMesh(120, 860, 3200, 24, 48, -s, textures.sandstone, '#f0ae81', textures.sandstoneBump, 2.2);
    wall.position.set(s * 76, 420, -1180);
    group.add(wall);
    world.addStaticBox(s * 118, 430, -1180, 62, 440, 1600, 0, 0, 0, 1, 'rock');

    // Canyon_SandstoneSpire fins framing canyon AND widening amphitheater past tunnel
    for (let i = 0; i < 11; i++) {
      const fz = -120 - i * 215;
      const widen = fz < -1480 ? (Math.abs(fz + 1480) * 0.28) : 0;
      const fx = s * (68 + (i % 2) * 14 + widen);
      const fh = 380 + (i % 3) * 95;
      const spire = cloneNamedPart(kit, 'Canyon_SandstoneSpire');
      if (spire) {
        spire.position.set(fx, 0, fz);
        spire.scale.set(1.0 + (fz < -1480 ? 0.45 : 0), fh / 180, 1.15 + (fz < -1480 ? 0.4 : 0));
        spire.rotation.y = (s < 0 ? 0.08 : Math.PI - 0.08) + (i % 3 - 1) * 0.08;
        group.add(spire);
      } else {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(30, fh, 68), wallMat);
        fin.position.set(fx, 190, fz);
        fin.castShadow = true;
        group.add(fin);
      }
      world.addStaticBox(fx, 190, fz, 17, 190, 34, 0, 0, 0, 1, 'rock');
    }
  }

  const landCenterZ = -1180;
  const mainLzX = 26;
  const yardLzX = -26;
  const yardLzZ = -760;

  // High-detail sandstone desert boulders strictly clear of railway & both basin Landing Zones
  const rockGeo = createOrganicRockGeometry(1.0, 2.7);
  const scrubMat = new THREE.MeshStandardMaterial({ color: '#6b7542', roughness: 0.94 });
  for (let i = 0; i < 42; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const bx = side * (16 + ((i * 19) % 34));
    const bz = -100 - ((i * 41) % 1280);
    if (Math.hypot(bx - mainLzX, bz - landCenterZ) < 26) continue;
    if (Math.hypot(bx - yardLzX, bz - yardLzZ) < 24) continue;
    const sc = 1.4 + (i % 4) * 1.1;
    const bc = cloneNamedPart(kit, 'Canyon_BoulderCluster');
    if (bc) {
      bc.position.set(bx, 0, bz);
      bc.rotation.y = i * 1.1;
      bc.scale.setScalar(0.85 + (i % 4) * 0.35);
      group.add(bc);
    } else {
      const boulder = new THREE.Mesh(rockGeo, wallMat);
      boulder.position.set(bx, sc * 0.45, bz);
      boulder.scale.set(sc * 1.2, sc * 0.72, sc * 1.0);
      boulder.rotation.set(i * 0.4, i * 1.1, 0);
      group.add(boulder);
      if (i % 2 === 0) {
        const bush = new THREE.Mesh(createOrganicRockGeometry(0.9, i), scrubMat);
        bush.position.set(bx + side * 2.8, 0.55, bz + 4);
        bush.scale.set(1.2, 0.65, 1.1);
        group.add(bush);
      }
    }
  }

  // Modular Blender Canyon_TrackEmbankment extending continuously into deep tunnel massif (z=-1460)
  if (kit) {
    const dummyT = new THREE.Object3D();
    const embMats = [];
    for (let z = -20; z >= -1460; z -= 80) {
      dummyT.position.set(0, 0, z);
      dummyT.rotation.set(0, 0, 0);
      dummyT.scale.setScalar(1.0);
      dummyT.updateMatrix();
      embMats.push(dummyT.matrix.clone());
    }
    const embInst = createInstancedPart(kit, 'Canyon_TrackEmbankment', embMats, { castShadow: false, receiveShadow: true });
    if (embInst) group.add(embInst);
  }
  world.addStaticBox(0, 12, -740, 4.6, 12, 740, 0, 0, 0, 1, 'steel');

  // 5 modular Warren steel truss portal spans WITH solid Jolt side & overhead colliders!
  const steelMat = new THREE.MeshStandardMaterial({ color: '#5c463b', roughness: 0.65, metalness: 0.55 });
  const bridgeZ = -580;
  for (let i = 0; i < 5; i++) {
    const z = bridgeZ - i * 44;
    const span = cloneNamedPart(kit, 'Canyon_TrussBridge');
    if (span) {
      span.position.set(0, 24, z);
      group.add(span);
    } else {
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 24, 1.1), steelMat);
        post.position.set(s * 6.5, 36, z);
        group.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(14.2, 1.1, 1.1), steelMat);
      beam.position.set(0, 48, z);
      group.add(beam);
    }
    for (const s of [-1, 1]) {
      world.addStaticBox(s * 7.2, 36, z, 0.7, 12, 22, 0, 0, 0, 1, 'steel');
    }
    world.addStaticBox(0, 48.2, z, 7.6, 0.7, 22, 0, 0, 0, 1, 'steel');
  }

  // Sculpted Blender Canyon_TunnelPortal embedded into the deep Monument-Valley sandstone massif (z=-1480)
  const tunnelZ = -1480;
  const tunnel = cloneNamedPart(kit, 'Canyon_TunnelPortal');
  if (tunnel) {
    tunnel.position.set(0, 0, tunnelZ);
    group.add(tunnel);
  }
  for (const s of [-1, 1]) {
    world.addStaticBox(s * 74, 120, tunnelZ, 64, 120, 22, 0, 0, 0, 1, 'rock');
  }
  world.addStaticBox(0, 139, tunnelZ, 18, 100, 22, 0, 0, 0, 1, 'rock');
  // Thick sculpted sandstone backing ridge shoulders sealing behind tunnel portal (zero thin paper wall!)
  if (kit) {
    for (const [bx, bz, sx, sy, sz, ry] of [
      [-110, tunnelZ - 140, 2.0, 1.25, 1.8, 0.4],
      [110, tunnelZ - 140, 2.0, 1.32, 1.8, -0.5],
      [0, tunnelZ - 360, 2.4, 1.5, 2.2, 0.15],
    ]) {
      const m = cloneNamedPart(kit, 'Canyon_DistantMesa');
      if (m) {
        m.position.set(bx, -2, bz);
        m.scale.set(sx, sy, sz);
        m.rotation.y = ry;
        group.add(m);
      }
    }
  }

  // Moving FREIGHT TRAIN: lead diesel locomotive + 5 alternating ochre/teal boxcars
  const trainGroup = new THREE.Group();
  const trainCars = [];
  const carColors = ['#697d82', '#996c3a', '#4f646e', '#a87d45'];
  for (let i = 0; i < 6; i++) {
    const zOff = i * 24 - 48; // i=0 front locomotive at -48 (-Z forward!)
    let car = null;
    if (kit) {
      const partName = i === 0
        ? 'Canyon_Locomotive'
        : (i % 2 === 1 ? 'Canyon_TrainCar_Ochre' : 'Canyon_TrainCar_Teal');
      car = cloneNamedPart(kit, partName);
    }
    if (car) {
      car.position.set(0, 0, zOff);
      trainGroup.add(car);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(4.8, 5.2, 22),
        new THREE.MeshStandardMaterial({ color: carColors[i % carColors.length], roughness: 0.62, metalness: 0.3 })
      );
      fallback.position.set(0, 2.6, zOff);
      fallback.castShadow = true;
      fallback.receiveShadow = true;
      trainGroup.add(fallback);
      car = fallback;
    }
    trainCars.push({ obj: car, zOff });
  }
  const trainStartZ = -600;
  trainGroup.position.set(0, 24, trainStartZ);
  group.add(trainGroup);
  const trainBody = world.addKinematicBox(0, 26.6, trainStartZ, 2.4, 2.6, 72, 'train');

  let trainZ = trainStartZ;
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(360, 4, 340),
    floorMat
  );
  pad.position.set(mainLzX, -2, landCenterZ);
  pad.receiveShadow = true;
  group.add(pad);

  // Natural grounded Canyon_MesaButte rising from desert floor (y=0..210) + Far Summit Mesa (z=-1660)!
  const mesaButte = cloneNamedPart(kit, 'Canyon_MesaButte');
  if (mesaButte) {
    mesaButte.position.set(-28, 0, -355);
    group.add(mesaButte);
  }
  world.addStaticBox(-28, 105, -355, 21, 105, 29, 0, 0, 0, 1, 'rock');

  const summitButte = cloneNamedPart(kit, 'Canyon_MesaButte');
  if (summitButte) {
    summitButte.position.set(0, 0, -1660);
    group.add(summitButte);
  }
  world.addStaticBox(0, 105, -1660, 21, 105, 29, 0, 0, 0, 1, 'rock');

  const mesaGear = createLandingGearSet({
    x: -28,
    baseY: 210,
    z: -355,
    cushionType: 'airbag',
    scale: 0.78,
  }, landingGear, world);
  group.add(mesaGear.group);

  const yardGear = createLandingGearSet({
    x: yardLzX,
    baseY: 0,
    z: yardLzZ,
    cushionType: 'airbag',
    scale: 0.85,
  }, landingGear, world);
  group.add(yardGear.group);

  const basinGear = createLandingGearSet({
    x: mainLzX,
    baseY: 0,
    z: landCenterZ,
    cushionType: 'net',
    scale: 1.0,
  }, landingGear, world);
  group.add(basinGear.group);

  const summitGear = createLandingGearSet({
    x: 0,
    baseY: 210,
    z: -1660,
    cushionType: 'airbag',
    scale: 0.78,
  }, landingGear, world);
  group.add(summitGear.group);

  const tempPads = [mesaGear, yardGear, basinGear, summitGear];
  const landingZones = [
    { id: 'mesa_overlook', name: 'Upper Mesa Airbag', kind: 'temp', x: -28, y: mesaGear.topY, z: -355, halfW: 12, halfD: 14, cushionType: 'airbag', gearRef: mesaGear },
    { id: 'rail_yard', name: 'Rail Yard Airbag', kind: 'temp', x: yardLzX, y: yardGear.topY, z: yardLzZ, halfW: 12, halfD: 15, cushionType: 'airbag', gearRef: yardGear },
    { id: 'desert_basin', name: 'Desert Catch Net', kind: 'main', x: mainLzX, y: basinGear.topY, z: landCenterZ, halfW: 16, halfD: 16, cushionType: 'net', gearRef: basinGear },
    { id: 'summit_mesa', name: 'Far Summit Airbag', kind: 'temp', x: 0, y: summitGear.topY, z: -1660, halfW: 12, halfD: 14, cushionType: 'airbag', gearRef: summitGear },
  ];
  const lzApi = createLandingZoneAPI(landingZones, null);

  return {
    id: 'canyon',
    spawnPos: new THREE.Vector3(0, 820, 0),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(mainLzX, basinGear.topY, landCenterZ),
    landingY: basinGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x + 28) <= 12 && Math.abs(z + 355) <= 14) return mesaGear.topY;
      if (Math.abs(x - yardLzX) <= 12 && Math.abs(z - yardLzZ) <= 15) return yardGear.topY;
      if (Math.abs(x - mainLzX) <= 16 && Math.abs(z - landCenterZ) <= 16) return basinGear.topY;
      if (Math.abs(x) <= 12 && Math.abs(z + 1660) <= 14) return summitGear.topY;
      return 0;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      if (pilotPos.y < 140 && trainZ > tunnelZ + 45) {
        out.set(0, 30.2, Math.max(tunnelZ + 40, trainZ + 12));
      } else {
        out.set(Math.sin(routeTime * 0.5) * 6, Math.max(38, pilotPos.y - 10), Math.max(tunnelZ + 80, pilotPos.z - 22));
      }
    },
    updatePack(packSim) {
      if (packSim.pos.y < 52 && trainZ > tunnelZ + 25 && packSim.pos.z > tunnelZ) {
        const targetZ = Math.max(tunnelZ + 20, trainZ + 6);
        packSim.vel.x = (0 - packSim.pos.x) * 2.5;
        packSim.vel.y = (30.0 - packSim.pos.y) * 5.0;
        packSim.vel.z = -18.5 + (targetZ - packSim.pos.z) * 0.8;
        packSim.world.setBodyVelocity(packSim.bodyId, packSim.vel.x, packSim.vel.y, packSim.vel.z);
        return { overrideVelocity: true, allowGround: true };
      }
      if (trainZ <= tunnelZ + 8 && !packSim.caught) {
        return { missed: true, reason: 'tunnel' };
      }
      return null;
    },
    constrainPilot(pos, vel) {
      // Wide outer boundary so real canyon cliffs, spires & tunnel wall collide!
      if (pos.x < -140) { pos.x = -140; if (vel.x < 0) vel.x *= -0.35; }
      if (pos.x > 140) { pos.x = 140; if (vel.x > 0) vel.x *= -0.35; }
    },
    getWindAt() {
      return null;
    },
    update(dt, time) {
      trainZ -= 18.5 * dt;
      if (trainZ < tunnelZ - 140) trainZ = -440;
      trainGroup.position.z = trainZ;
      // Hide cars that enter inside the mountain tunnel so nothing clips out the far side!
      for (const tc of trainCars) {
        tc.obj.visible = (trainZ + tc.zOff) > (tunnelZ - 12);
      }
      world.setBodyTransform(trainBody, 0, 26.6, trainZ, 0, 0, 0, 1);
      for (const p of tempPads) p.update(dt, time);
      return { sprayVeil: 0, rain: 0, lightning: 0, inWaterMute: false };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
