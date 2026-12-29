// Route 05: BLUE ICE (Leading color: Subsurface Glacial Cerulean)
// Anti-clipping glacier_kit.glb (narrowed fluted walls cleanly outside ±30 corridor),
// high overhead ice arches, seamless snowfield basin, moraine rocks & spindrift snow.
import * as THREE from 'three';
import { createDistantMountainRing, createSculptedCliffMesh, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';
import { cloneNamedPart, createInstancedPart } from '../../assets/asset-loader.js';

export function buildGlacierRoute({ group, world, textures, assets = {}, landingGear = null }) {
  const kit = assets.kit || null;
  const glacierRing = createDistantMountainRing(3800, -40, '#59a6cf', 1080, textures);
  glacierRing.position.z = -1000;
  group.add(glacierRing);

  // Sculpted glowing blue-ice crevasse walls with accurate Jolt colliders (tag='ice')
  for (const s of [-1, 1]) {
    const wall = createSculptedCliffMesh(90, 960, 1500, 26, 38, -s, textures.blueIce, '#8cdbff', textures.blueIceBump, 1.8);
    wall.material.emissive = new THREE.Color('#146899');
    wall.material.emissiveIntensity = 0.26;
    wall.material.roughness = 0.22;
    wall.position.set(s * 42, 430, -580);
    group.add(wall);
    world.addStaticBox(s * 76, 430, -580, 40, 480, 750, 0, 0, 0, 1, 'ice');
  }

  // Narrowed fluted Glacier_IceWall fins seated cleanly OUTSIDE ±34 corridor!
  const dummy = new THREE.Object3D();
  if (kit) {
    for (let i = 0; i < 6; i++) {
      const z = -140 - i * 195;
      for (const s of [-1, 1]) {
        const iw = cloneNamedPart(kit, 'Glacier_IceWall');
        if (iw) {
          iw.position.set(s * (48 + (i % 2) * 4), 0, z);
          iw.scale.set(1.0, 2.3 + (i % 3) * 0.45, 1.35);
          iw.rotation.y = (s < 0 ? 0.04 : Math.PI - 0.04);
          group.add(iw);
        }
      }
    }

    // Jagged serac ice spires strictly along outer crests & basin flanks (|x| >= 40)
    const shardMats = [];
    for (let i = 0; i < 32; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = side * (40 + ((i * 13) % 24));
      const sz = -80 - ((i * 41) % 1260);
      const sy = i < 18 ? 0 : 420 + (i % 4) * 50;
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.setScalar(1.0 + (i % 4) * 0.25);
      dummy.updateMatrix();
      shardMats.push(dummy.matrix.clone());
    }
    const shards = createInstancedPart(kit, 'Glacier_IceShard', shardMats);
    if (shards) group.add(shards);
  }

  // High-detail sculpted outer ice spurs strictly outside ±48 (zero corridor intrusion!)
  if (kit) {
    for (const [sy, sz] of [[540, -390], [320, -720]]) {
      for (const s of [-1, 1]) {
        const sp = cloneNamedPart(kit, 'Glacier_IceShard');
        if (sp) {
          sp.position.set(s * 54, sy, sz);
          sp.rotation.z = s * 0.45;
          sp.scale.setScalar(1.3);
          group.add(sp);
        }
      }
    }
  }

  // Textured wind-sculpted snowfield glacier basin covering full max-glide horizon
  const landCenterZ = -1180;
  const basinMat = new THREE.MeshStandardMaterial({
    map: textures.snowBasin,
    bumpMap: textures.snowBasinBump,
    bumpScale: 0.55,
    roughness: 0.72,
    metalness: 0.04,
  });
  const basin = new THREE.Mesh(new THREE.BoxGeometry(7400, 4, 7400), basinMat);
  basin.position.set(0, -2, -1100);
  basin.receiveShadow = true;
  group.add(basin);
  world.addStaticBox(0, -2, -1100, 3700, 2, 3700, 0, 0, 0, 1, 'snow');

  // Glacial Amphitheater & Far Icefield beyond crevasse exit (-1380 -> -2950)
  if (kit) {
    const farWallMats = [];
    for (let i = 0; i < 6; i++) {
      const fz = -1480 - i * 260;
      const widen = 120 + i * 52;
      for (const s of [-1, 1]) {
        dummy.position.set(s * widen, 0, fz);
        dummy.rotation.set(0, s < 0 ? 0.24 : Math.PI - 0.24, 0);
        dummy.scale.set(1.8 + (i % 2) * 0.4, 2.2 + (i % 3) * 0.55, 1.9);
        dummy.updateMatrix();
        farWallMats.push(dummy.matrix.clone());
      }
    }
    const farWalls = createInstancedPart(kit, 'Glacier_IceWall', farWallMats, { castShadow: false, receiveShadow: false });
    if (farWalls) group.add(farWalls);

    const farShardMats = [];
    for (let i = 0; i < 48; i++) {
      const row = Math.floor(i / 8);
      const col = i % 8;
      const fx = (col - 3.5) * (95 + row * 28) + Math.sin(i * 1.9) * 32;
      const fz = -1420 - row * 260 - (col % 3) * 65;
      dummy.position.set(fx, 0, fz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.setScalar(1.3 + (i % 4) * 0.45);
      dummy.updateMatrix();
      farShardMats.push(dummy.matrix.clone());
    }
    const farShards = createInstancedPart(kit, 'Glacier_IceShard', farShardMats, { castShadow: false, receiveShadow: false });
    if (farShards) group.add(farShards);

    const farMoraineMats = [];
    for (let i = 0; i < 28; i++) {
      const mx = ((i % 7) - 3) * 140 + Math.sin(i * 2.5) * 40;
      const mz = -1480 - Math.floor(i / 7) * 340;
      dummy.position.set(mx, 0, mz);
      dummy.rotation.set(0, i * 1.4, 0);
      dummy.scale.setScalar(1.4 + (i % 4) * 0.45);
      dummy.updateMatrix();
      farMoraineMats.push(dummy.matrix.clone());
    }
    const farMor = createInstancedPart(kit, 'Glacier_MoraineRocks', farMoraineMats, { castShadow: false, receiveShadow: false });
    if (farMor) group.add(farMor);
  }

  // Blender-modeled frost-dusted angular granite moraine boulders around basecamp basin
  if (kit) {
    const moraineMats = [];
    for (let i = 0; i < 24; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (24 + ((i * 17) % 34));
      const bz = landCenterZ - 140 + ((i * 31) % 360);
      const sc = 0.85 + (i % 4) * 0.35;
      dummy.position.set(bx, 0, bz);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      moraineMats.push(dummy.matrix.clone());
    }
    const morInst = createInstancedPart(kit, 'Glacier_MoraineRocks', moraineMats, { castShadow: false, receiveShadow: true });
    if (morInst) group.add(morInst);
  }

  // Expanded alpine geodesic expedition basecamp tents & sleds (8 tents — amber/navy only!)
  const tentMat = new THREE.MeshStandardMaterial({ color: '#e6a235', roughness: 0.72 });
  for (let i = 0; i < 8; i++) {
    const tx = (i % 2 === 0 ? -1 : 1) * (18 + (i % 3) * 5.5);
    const tz = landCenterZ - 36 + Math.floor(i / 2) * 18;
    const tent = cloneNamedPart(kit, 'Glacier_BasecampTent');
    if (tent) {
      tent.position.set(tx, 0, tz);
      tent.rotation.y = i * 0.85;
      tent.scale.setScalar(1.18);
      group.add(tent);
    } else {
      const t = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.4, 4), tentMat);
      t.position.set(tx, 1.2, tz);
      group.add(t);
    }
  }

  // Tumbling jagged Blender Glacier_IceChunk avalanche blocks + billowing snow mist sprites!
  const avCount = 72;
  let avChunkGeo = null;
  let avChunkMat = null;
  const chunkTpl = kit?.getObjectByName('Glacier_IceChunk');
  if (chunkTpl) {
    chunkTpl.traverse((o) => {
      if (!avChunkGeo && o.isMesh && o.geometry) {
        avChunkGeo = o.geometry;
        avChunkMat = o.material;
      }
    });
  }
  const avMesh = avChunkGeo
    ? new THREE.InstancedMesh(avChunkGeo, avChunkMat, avCount)
    : new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#e3f4fc', roughness: 0.85 }), avCount);
  const avSeeds = [];
  for (let i = 0; i < avCount; i++) {
    avSeeds.push({
      ox: (Math.random() - 0.5) * 24,
      oy: (Math.random() - 0.5) * 20,
      oz: (Math.random() - 0.5) * 76,
      sc: 0.9 + Math.random() * 1.9,
      ph: Math.random() * Math.PI * 2,
    });
  }
  group.add(avMesh);

  // Grounded continuous fluted Blender Glacier_IceShelf (y=0..240) + Airbag & Basecamp CatchNet!
  const iceShelf = cloneNamedPart(kit, 'Glacier_IceShelf');
  if (iceShelf) {
    iceShelf.position.set(-24, 0, -610);
    group.add(iceShelf);
  }
  world.addStaticBox(-24, 120, -610, 17, 120, 26, 0, 0, 0, 1, 'ice');
  const shelfTent = cloneNamedPart(kit, 'Glacier_BasecampTent');
  if (shelfTent) {
    shelfTent.position.set(-34, 240, -626);
    shelfTent.rotation.y = 0.7;
    shelfTent.scale.setScalar(1.05);
    group.add(shelfTent);
  }

  const shelfGear = createLandingGearSet({
    x: -24,
    baseY: 240,
    z: -610,
    cushionType: 'airbag',
    scale: 0.72,
  }, landingGear, world);
  group.add(shelfGear.group);

  const basinGear = createLandingGearSet({
    x: 0,
    baseY: 0,
    z: landCenterZ,
    cushionType: 'net',
    scale: 1.0,
  }, landingGear, world);
  group.add(basinGear.group);

  const tempPads = [shelfGear, basinGear];
  const landingZones = [
    { id: 'ice_terrace', name: 'Ice Shelf Airbag', kind: 'temp', x: -24, y: shelfGear.topY, z: -610, halfW: 11, halfD: 13, cushionType: 'airbag', gearRef: shelfGear },
    { id: 'basecamp_basin', name: 'Basecamp Catch Net', kind: 'main', x: 0, y: basinGear.topY, z: landCenterZ, halfW: 16, halfD: 16, cushionType: 'net', gearRef: basinGear },
  ];

  const lzApi = createLandingZoneAPI(landingZones, null);

  return {
    id: 'glacier',
    spawnPos: new THREE.Vector3(0, 940, 0),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(0, basinGear.topY, landCenterZ),
    landingY: basinGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x + 24) <= 11 && Math.abs(z + 610) <= 13) return shelfGear.topY;
      if (Math.abs(x) <= 16 && Math.abs(z - landCenterZ) <= 16) return basinGear.topY;
      return 0;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      out.set(Math.sin(routeTime * 0.6) * 5, Math.max(46, pilotPos.y - 10), Math.max(landCenterZ + 110, pilotPos.z - 24));
    },
    constrainPilot(pos, vel) {
      // Wide outer boundary so blue-ice crevasse walls genuinely collide!
      if (pos.x < -90) { pos.x = -90; if (vel.x < 0) vel.x *= -0.35; }
      if (pos.x > 90) { pos.x = 90; if (vel.x > 0) vel.x *= -0.35; }
    },
    getWindAt() {
      return null;
    },
    update(dt, time, pilotPos) {
      const baseZ = Math.max(landCenterZ + 80, pilotPos.z - 38);
      const baseY = Math.max(12, pilotPos.y - 18);
      for (let i = 0; i < avCount; i++) {
        const s = avSeeds[i];
        dummy.position.set(
          s.ox + Math.sin(time * 2.2 + s.ph) * 2.4,
          baseY + s.oy + Math.cos(time * 1.9 + s.ph) * 1.8,
          baseZ + s.oz
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s.sc, s.sc * 0.72, s.sc);
        dummy.updateMatrix();
        avMesh.setMatrixAt(i, dummy.matrix);
      }
      avMesh.instanceMatrix.needsUpdate = true;
      for (const p of tempPads) p.update(dt, time);

      return { sprayVeil: 0, rain: 0, lightning: 0, inWaterMute: false };
    },
    dispose() {},
  };
}
