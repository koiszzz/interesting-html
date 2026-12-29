// Route 06: THE SINKHOLE (Leading color: Tropical Emerald & Turquoise)
// Textured jungle plateau, dense canopy forest, non-clipping mossy limestone overhang rim + vines,
// cascading shaft waterfalls, volumetric sunbeams, scattering white seabirds & cenote island.
import * as THREE from 'three';
import { createMeadowGrass } from '../grass.js';
import { createDistantMountainRing, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';
import { cloneNamedPart, createInstancedPart } from '../../assets/asset-loader.js';

function _makeShaftWaterfallTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 256);
  for (let i = 0; i < 28; i++) {
    const x = (i / 28) * 64;
    const hFade = Math.sin(((i + 0.5) / 28) * Math.PI);
    const ea = hFade * hFade;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(220,248,255,0.0)');
    g.addColorStop(0.15, `rgba(228,250,255,${(0.58 * ea).toFixed(3)})`);
    g.addColorStop(0.85, `rgba(218,246,252,${(0.52 * ea).toFixed(3)})`);
    g.addColorStop(1, 'rgba(215,244,250,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2 + (i % 3), 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

export function buildSinkholeRoute({ group, world, textures, quality, assets = {}, landingGear = null }) {
  const kit = assets.kit || null;
  const disposables = [];
  const sinkRing = createDistantMountainRing(3800, -10, '#2a5a4e', 1020, textures);
  sinkRing.position.z = -1000;
  group.add(sinkRing);

  const shaftZ = -340;
  const shaftRadius = 112;

  // Vast rainforest upper plateau extending cleanly out to the horizon ring
  const rimMat = new THREE.MeshStandardMaterial({
    map: textures.jungleFloor,
    roughness: 0.92,
  });
  const rimGeo = new THREE.RingGeometry(shaftRadius, 3850, 48, 2);
  rimGeo.rotateX(-Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.set(0, 580, shaftZ);
  group.add(rim);

  // 4 static Jolt plateau colliders framing shaft opening (±114) so pilot never falls through plateau!
  const pOuter = 2400;
  const pClear = shaftRadius + 2; // 114 m clear shaft mouth
  const pHalfSpan = (pOuter - pClear) * 0.5;
  world.addStaticBox(0, 578, shaftZ + pClear + pHalfSpan, pOuter, 2, pHalfSpan, 0, 0, 0, 1, 'meadow');
  world.addStaticBox(0, 578, shaftZ - pClear - pHalfSpan, pOuter, 2, pHalfSpan, 0, 0, 0, 1, 'meadow');
  world.addStaticBox(-pClear - pHalfSpan, 578, shaftZ, pHalfSpan, 2, pClear, 0, 0, 0, 1, 'meadow');
  world.addStaticBox(pClear + pHalfSpan, 578, shaftZ, pHalfSpan, 2, pClear, 0, 0, 0, 1, 'meadow');

  // 16-segment Jolt static limestone shaft wall ring (radius=110, tag='rock') so hitting wall crashes!
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const wx = Math.cos(a) * (shaftRadius - 2);
    const wz = shaftZ + Math.sin(a) * (shaftRadius - 2);
    const wq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    world.addStaticBox(wx, 290, wz, 6, 290, 26, wq.x, wq.y, wq.z, wq.w, 'rock');
  }

  // Sheer vertical circular limestone shaft with balanced world-tiled rock + bump map
  const shaftTex = textures.limestone.clone();
  shaftTex.needsUpdate = true;
  shaftTex.repeat.set(16, 4);
  const shaftBump = textures.limestoneBump.clone();
  shaftBump.needsUpdate = true;
  shaftBump.repeat.set(16, 4);
  disposables.push(shaftTex, shaftBump);

  const shaftMat = new THREE.MeshStandardMaterial({
    map: shaftTex,
    bumpMap: shaftBump,
    bumpScale: 2.0,
    color: '#9db093',
    roughness: 0.88,
    side: THREE.BackSide,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftRadius, shaftRadius * 0.92, 586, 44, 8, true), shaftMat);
  shaft.position.set(0, 290, shaftZ);
  group.add(shaft);

  // 4 cascading waterfalls plunging cleanly down inner walls into splash mist clouds
  const wfTex = _makeShaftWaterfallTex();
  disposables.push(wfTex);
  const wfMat = new THREE.MeshBasicMaterial({
    map: wfTex,
    color: '#e5fbff',
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const splashMat = new THREE.SpriteMaterial({
    map: textures.softCloud,
    color: '#e2f9ff',
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.45;
    const rx = Math.cos(a) * (shaftRadius - 10);
    const rz = shaftZ + Math.sin(a) * (shaftRadius - 10);
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(16, 535), wfMat);
    wf.position.set(rx, 268, rz);
    wf.lookAt(0, 268, shaftZ);
    group.add(wf);

    const sp = new THREE.Sprite(splashMat);
    sp.position.set(rx, 14, rz);
    sp.scale.set(42, 24, 1);
    group.add(sp);
  }

  // Soft edge-faded volumetric sunbeam shader (zero stepped concentric rings!)
  const rayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#fff1c2') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 2.4);
        float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
        float alpha = fresnel * vertFade * 0.14;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  for (let i = 0; i < 2; i++) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(42 + i * 12, 600, 24, 1, true), rayMat);
    beam.position.set(-10 + i * 20, 290, shaftZ - 8 + i * 12);
    beam.rotation.z = 0.12;
    group.add(beam);
  }

  // Mossy limestone rim boulders (pulled slightly outward so overhang + vines frame rim cleanly!)
  const dummy = new THREE.Object3D();
  if (kit) {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const rr = shaftRadius + 6;
      const rx = Math.cos(ang) * rr;
      const rz = shaftZ + Math.sin(ang) * rr;
      if (Math.abs(rx) < 16 && rz > -235) continue;
      const boulder = cloneNamedPart(kit, 'Sinkhole_RockRim');
      if (boulder) {
        boulder.position.set(rx, 574, rz);
        boulder.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang)) + Math.PI;
        boulder.scale.set(1.26, 1.15 + (i % 3) * 0.18, 1.2);
        group.add(boulder);
      }
    }

    // Dense overlapping rainforest canopy carpeting the upper plateau out to r=1650m (zero bare void!)
    const jCount = quality === 'low' ? 140 : 320;
    const pCount = quality === 'low' ? 30 : 85;
    const rimTreeMats = [];
    for (let i = 0; i < jCount; i++) {
      const ang = (i / jCount) * Math.PI * 2 * 5 + Math.sin(i * 2.1) * 0.15;
      const tier = i < jCount * 0.65 ? (shaftRadius + 14 + Math.pow(((i * 37) % 100) / 100, 1.05) * 280) : (400 + ((i * 89) % 1250));
      const tx = Math.cos(ang) * tier;
      const tz = shaftZ + Math.sin(ang) * tier;
      if (Math.hypot(tx, tz - (-196)) < 32) continue;
      dummy.position.set(tx, 580, tz);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.setScalar(tier > 400 ? (1.9 + (i % 4) * 0.5) : (1.15 + (i % 5) * 0.28));
      dummy.updateMatrix();
      rimTreeMats.push(dummy.matrix.clone());
    }
    const rimTrees = createInstancedPart(kit, 'Sinkhole_JungleTree', rimTreeMats, { castShadow: false, receiveShadow: false });
    if (rimTrees) group.add(rimTrees);

    // 24 scaled karst limestone hill domes across far jungle plateau (r=350..1800m)
    const karstMats = [];
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + 0.12;
      const rr = 380 + (i % 4) * 380 + Math.sin(i * 3.1) * 90;
      dummy.position.set(Math.cos(ang) * rr, 558, shaftZ + Math.sin(ang) * rr);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(2.8 + (i % 3) * 1.1, 2.2 + (i % 4) * 0.9, 2.6 + (i % 2) * 1.0);
      dummy.updateMatrix();
      karstMats.push(dummy.matrix.clone());
    }
    const karstHills = createInstancedPart(kit, 'Sinkhole_RockRim', karstMats, { castShadow: false, receiveShadow: false });
    if (karstHills) group.add(karstHills);

    const rimPalmMats = [];
    for (let i = 0; i < pCount; i++) {
      const ang = (i / pCount) * Math.PI * 2 + Math.cos(i * 3.1) * 0.08;
      const rr = shaftRadius + 10 + (i % 4) * 18;
      const tx = Math.cos(ang) * rr;
      const tz = shaftZ + Math.sin(ang) * rr;
      if (Math.hypot(tx, tz - (-196)) < 32) continue;
      dummy.position.set(tx, 580, tz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.setScalar(1.1 + (i % 3) * 0.2);
      dummy.updateMatrix();
      rimPalmMats.push(dummy.matrix.clone());
    }
    const rimPalms = createInstancedPart(kit, 'Sinkhole_Palm', rimPalmMats, { castShadow: false, receiveShadow: false });
    if (rimPalms) group.add(rimPalms);
  }

  // Luminous turquoise cenote lake with subtle wave texture
  const lakeMat = new THREE.MeshStandardMaterial({
    map: textures.oceanWaves,
    color: '#2ad6cf',
    emissive: '#0c6b69',
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.14,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(shaftRadius * 1.05, 48), lakeMat);
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(0, -0.4, shaftZ);
  group.add(lake);

  // Blender-modeled organic terraced limestone cenote island (replaces CylinderGeometry & shore icosahedrons!)
  const cenoteIsland = cloneNamedPart(kit, 'Sinkhole_CenoteIsland');
  if (cenoteIsland) {
    cenoteIsland.position.set(0, 0, shaftZ);
    group.add(cenoteIsland);
  }
  world.addStaticBox(0, -2, shaftZ, 36, 2, 36, 0, 0, 0, 1, 'meadow');

  // Soft billowing rim mist puffs (never a flat polygon ring cutting through rocks!)
  const mistMat = new THREE.SpriteMaterial({
    map: textures.softCloud,
    color: '#e0f0ea',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const sp = new THREE.Sprite(mistMat);
    sp.position.set(Math.cos(ang) * (shaftRadius - 18), 552 + (i % 3) * 8, shaftZ + Math.sin(ang) * (shaftRadius - 18));
    sp.scale.set(62, 30, 1);
    group.add(sp);
  }

  // Scattering flock of sculpted white tropical seabirds bursting up from the rim
  const birdCount = 48;
  let birdGeo = null;
  let birdMat = null;
  const birdTemplate = kit?.getObjectByName('Sinkhole_Bird');
  if (birdTemplate) {
    birdTemplate.traverse((obj) => {
      if (!birdGeo && obj.isMesh && obj.geometry) {
        birdGeo = obj.geometry;
        birdMat = obj.material;
      }
    });
  }
  if (!birdGeo) {
    birdGeo = new THREE.ConeGeometry(0.9, 3.2, 4);
    birdGeo.scale(1.6, 0.22, 0.7);
    birdMat = new THREE.MeshBasicMaterial({ color: '#f5f2ea' });
  }
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  const birdData = [];
  for (let i = 0; i < birdCount; i++) {
    const ang = (i / birdCount) * Math.PI * 2;
    const rad = shaftRadius - 24 + (i % 5) * 6;
    birdData.push({
      x: Math.cos(ang) * rad,
      y: 558 + (i % 4) * 14,
      z: shaftZ + Math.sin(ang) * rad,
      ang,
      spd: 9 + (i % 6) * 2.1,
      ph: i * 0.7,
    });
  }
  group.add(birds);

  // Island palms & tropical trees
  if (kit) {
    const palmMats = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 27 + (i % 2) * 3.5;
      dummy.position.set(Math.cos(a) * r, 0, shaftZ + Math.sin(a) * r);
      dummy.rotation.set(0, -a + Math.PI * 0.5, 0);
      dummy.scale.setScalar(0.92 + (i % 3) * 0.14);
      dummy.updateMatrix();
      palmMats.push(dummy.matrix.clone());
    }
    const islandPalms = createInstancedPart(kit, 'Sinkhole_Palm', palmMats);
    if (islandPalms) group.add(islandPalms);

    const islandTreesMats = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.35;
      const r = 24;
      dummy.position.set(Math.cos(a) * r, 0, shaftZ + Math.sin(a) * r);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.setScalar(0.85 + (i % 2) * 0.15);
      dummy.updateMatrix();
      islandTreesMats.push(dummy.matrix.clone());
    }
    const islandTrees = createInstancedPart(kit, 'Sinkhole_JungleTree', islandTreesMats);
    if (islandTrees) group.add(islandTrees);
  }

  // Dense island meadow grass
  const grass = createMeadowGrass(0, 0.2, shaftZ, 32, quality);
  group.add(grass.mesh);

  // Grounded natural Blender structures: RimDeck (y=580.6), KarstLedge balcony (y=250) & Cenote Island CatchNet!
  const rimDeck = cloneNamedPart(kit, 'Sinkhole_RimDeck');
  if (rimDeck) {
    rimDeck.position.set(0, 580.6, -196);
    group.add(rimDeck);
  }
  world.addStaticBox(0, 579.8, -196, 17, 0.8, 17, 0, 0, 0, 1, 'pad');

  const karstLedge = cloneNamedPart(kit, 'Sinkhole_KarstLedge');
  if (karstLedge) {
    karstLedge.position.set(-84, 250, -340);
    group.add(karstLedge);
  }
  world.addStaticBox(-84, 214, -340, 17, 36, 23, 0, 0, 0, 1, 'rock');

  const rimGear = createLandingGearSet({
    x: 0,
    baseY: 580.6,
    z: -196,
    cushionType: 'airbag',
    scale: 0.75,
  }, landingGear, world);
  group.add(rimGear.group);

  const balconyGear = createLandingGearSet({
    x: -84,
    baseY: 250,
    z: -340,
    cushionType: 'airbag',
    scale: 0.70,
  }, landingGear, world);
  group.add(balconyGear.group);

  const islandGear = createLandingGearSet({
    x: 0,
    baseY: 0.2,
    z: shaftZ,
    cushionType: 'net',
    scale: 1.0,
  }, landingGear, world);
  group.add(islandGear.group);

  const tempPads = [rimGear, balconyGear, islandGear];
  const landingZones = [
    { id: 'rim_clearing', name: 'Rainforest Rim Airbag', kind: 'temp', x: 0, y: rimGear.topY, z: -196, halfW: 12, halfD: 14, cushionType: 'airbag', gearRef: rimGear },
    { id: 'cenote_balcony', name: 'Karst Balcony Airbag', kind: 'temp', x: -84, y: balconyGear.topY, z: -340, halfW: 11, halfD: 13, cushionType: 'airbag', gearRef: balconyGear },
    { id: 'cenote_island', name: 'Cenote Catch Net', kind: 'main', x: 0, y: islandGear.topY, z: shaftZ, halfW: 16, halfD: 16, cushionType: 'net', gearRef: islandGear },
  ];
  const lzApi = createLandingZoneAPI(
    landingZones,
    (x, y, z) => y < 100 && Math.hypot(x, z - shaftZ) > 36
  );

  return {
    id: 'sinkhole',
    spawnPos: new THREE.Vector3(0, 740, -140),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(0, islandGear.topY, shaftZ),
    landingY: islandGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x) <= 12 && Math.abs(z + 196) <= 14) return rimGear.topY;
      if (Math.abs(x + 84) <= 11 && Math.abs(z + 340) <= 13) return balconyGear.topY;
      if (Math.abs(x) <= 16 && Math.abs(z - shaftZ) <= 16) return islandGear.topY;
      const d = Math.hypot(x, z - shaftZ);
      if (d < 36) return 0.2;
      if (d >= shaftRadius - 1) return 580;
      return -0.4;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      const spiral = pilotPos.y < 600 ? 18 : 8;
      const t = routeTime * 0.85;
      out.set(Math.sin(t) * spiral, Math.max(42, pilotPos.y - 11), shaftZ + Math.cos(t) * spiral);
    },
    constrainPilot(pos, vel) {
      // Wide outer boundary only so the 16-segment limestone shaft walls genuinely collide!
      if (pos.x < -450) { pos.x = -450; if (vel.x < 0) vel.x *= -0.35; }
      if (pos.x > 450) { pos.x = 450; if (vel.x > 0) vel.x *= -0.35; }
    },
    getWindAt() {
      return null;
    },
    update(dt, time, pilotPos, canopyPos, propPos, propActive, footPos) {
      wfTex.offset.y = (time * 0.55) % 1;
      const nearRim = pilotPos.y < 760;
      for (let i = 0; i < birdCount; i++) {
        const b = birdData[i];
        if (nearRim) {
          b.y += dt * (b.spd * 0.65);
          b.x += Math.cos(b.ang + time * 0.5) * dt * b.spd * 0.55;
          b.z += Math.sin(b.ang + time * 0.5) * dt * b.spd * 0.55;
        }
        dummy.position.set(b.x, b.y + Math.sin(time * 8 + b.ph) * 0.4, b.z);
        dummy.rotation.set(0, -b.ang, Math.sin(time * 14 + b.ph) * 0.4);
        dummy.scale.setScalar(1.3);
        dummy.updateMatrix();
        birds.setMatrixAt(i, dummy.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;

      grass.update(dt, canopyPos, propPos, propActive, footPos);
      for (const p of tempPads) p.update(dt, time);
      return { sprayVeil: 0, rain: 0, lightning: 0, inWaterMute: false };
    },
    dispose() {
      grass.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
