// Shared route manager: builds one route at a time, adds real 3D distant mountain ring,
// soft billowing radial-alpha cloud puffs (no solid capsule polygons!), and guarantees leak-free disposal.
import * as THREE from 'three';
import { buildFjordRoute } from './routes/fjord.js';
import { buildCanyonRoute } from './routes/canyon.js';
import { buildStormRoute } from './routes/storm.js';
import { buildCityRoute } from './routes/city.js';
import { buildGlacierRoute } from './routes/glacier.js';
import { buildSinkholeRoute } from './routes/sinkhole.js';
import { cloneNamedPart } from '../assets/asset-loader.js';

const BUILDERS = {
  fjord: buildFjordRoute,
  canyon: buildCanyonRoute,
  storm: buildStormRoute,
  city: buildCityRoute,
  glacier: buildGlacierRoute,
  sinkhole: buildSinkholeRoute,
};

// Deterministic cliff displacement matching createSculptedCliffMesh so props anchor flush to rock!
export function getCliffDisplacedX(localY, localZ, height, depth, faceDirX) {
  const buttress =
    Math.sin(localZ * 0.014 + localY * 0.008) * 14 +
    Math.sin(localZ * 0.036 - localY * 0.022) * 7.5 +
    Math.cos(localY * 0.045) * 4.5 +
    Math.sin(localZ * 0.08) * 2.5;
  const hNorm = (localY + height * 0.5) / height;
  const shoulder = hNorm > 0.78 ? -Math.min(110, (hNorm - 0.78) * 160) : 0;
  // Natural Z-end headland taper (prevents sharp vertical cliff edges)
  const zNorm = Math.min(1, Math.abs(localZ) / (depth * 0.5));
  const zFade = zNorm > 0.86 ? -Math.pow((zNorm - 0.86) / 0.14, 1.8) * 65 : 0;
  return faceDirX * (buttress + shoulder + zFade);
}

// Layered textured distant mountain range (never a flat untextured solid cylinder!)
export function createDistantMountainRing(radius = 2700, baseY = -40, colorHex = '#5f7c8f', peakHeight = 720, textures = null, opts = {}) {
  const ringGroup = new THREE.Group();
  const customMap = opts.mapTex || textures?.mountainRidge || null;
  const emissiveMap = opts.emissiveMap || null;
  const layers = opts.singleLayer
    ? [{ r: radius, h: peakHeight, tint: colorHex, yOff: 0, phase: 0.4, seed: 1.0 }]
    : [
        { r: radius, h: peakHeight, tint: colorHex, yOff: 0, phase: 0.4, seed: 1.0 },
        { r: radius * 0.84, h: peakHeight * 0.72, tint: colorHex, yOff: -12, phase: 2.1, seed: 1.35 },
      ];

  const baseCol = new THREE.Color(colorHex);
  const crestCol = new THREE.Color('#dce6ed').lerp(baseCol, 0.45);
  const lowCol = baseCol.clone().multiplyScalar(0.68);

  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const geo = new THREE.CylinderGeometry(L.r, L.r * 1.04, L.h, 96, 8, true);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const hNorm = Math.max(0, Math.min(1, (y + L.h * 0.5) / L.h));
      if (!opts.flatTop && y > -L.h * 0.48) {
        const ang = Math.atan2(z, x);
        const ridge =
          Math.sin(ang * 6.0 * L.seed + L.phase) * 0.34 +
          Math.sin(ang * 13.0 * L.seed - 1.2) * 0.22 +
          Math.sin(ang * 25.0 + 2.1) * 0.14 +
          Math.cos(ang * 41.0) * 0.08;
        pos.setY(i, y + ridge * L.h * 0.62 * hNorm);
      }
      if (opts.noVertexTint) {
        tmpCol.set('#ffffff');
      } else if (hNorm < 0.5) {
        tmpCol.copy(lowCol).lerp(baseCol, hNorm * 2.0);
      } else {
        tmpCol.copy(baseCol).lerp(crestCol, (hNorm - 0.5) * 2.0);
      }
      if (li === 1 && !opts.noVertexTint) tmpCol.multiplyScalar(0.86);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: opts.tint || '#ffffff',
      vertexColors: !opts.noVertexTint,
      map: customMap,
      emissiveMap,
      emissive: emissiveMap ? new THREE.Color(opts.emissiveColor || '#ffd796') : new THREE.Color('#000000'),
      emissiveIntensity: emissiveMap ? (opts.emissiveIntensity ?? 0.45) : 0,
      transparent: Boolean(opts.transparent),
      opacity: opts.opacity ?? 1.0,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.BackSide,
      depthWrite: !opts.transparent,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = baseY + L.yOff + L.h * (opts.centerFactor ?? 0.32);
    ringGroup.add(mesh);
  }
  return ringGroup;
}

// Sculpted organic cliff wall geometry with world-scaled UVs & natural Z-end headland tapering
export function createSculptedCliffMesh(width, height, depth, segY, segZ, faceDirX, texture, tintHex = '#ffffff', bumpMap = null, bumpScale = 1.6) {
  const geo = new THREE.PlaneGeometry(depth, height, segZ, segY);
  // Rotate plane so its front face points along +X (faceDirX = +1) or -X (faceDirX = -1)
  geo.rotateY(faceDirX > 0 ? Math.PI / 2 : -Math.PI / 2);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const tileU = Math.max(2, depth / 115);
  const tileV = Math.max(2, height / 115);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hNorm = (y + height * 0.5) / height;

    pos.setX(i, x + getCliffDisplacedX(y, z, height, depth, faceDirX));
    // Smooth rolling ridge crest
    if (hNorm > 0.94) {
      pos.setY(i, y + Math.sin(z * 0.011) * 18 + Math.cos(z * 0.023) * 8);
    }
    uv.setXY(i, uv.getX(i) * tileU, uv.getY(i) * tileV);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    bumpMap: bumpMap || null,
    bumpScale: bumpMap ? bumpScale : 0,
    color: tintHex,
    roughness: 0.9,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// Shared helper generating classifyTouchdown() & getNearestLandingZone() for every route
export function createLandingZoneAPI(landingZones, isWaterFn = null) {
  function insideZone(z, x, y, pz, yTol = 6.5) {
    if (Math.abs(y - z.y) > yTol) return false;
    if (z.radius) return Math.hypot(x - z.x, pz - z.z) <= z.radius;
    return Math.abs(x - z.x) <= z.halfW && Math.abs(pz - z.z) <= z.halfD;
  }

  return {
    landingZones,
    classifyTouchdown(x, y, pz) {
      for (const z of landingZones) {
        if (insideZone(z, x, y, pz)) {
          return {
            surface: z.kind === 'main' ? 'main_lz' : 'temp_lz',
            zone: z,
            safe: true,
            cushionType: z.cushionType || null,
          };
        }
      }
      if (isWaterFn && isWaterFn(x, y, pz)) {
        return { surface: 'water', zone: null, safe: false, cushionType: null };
      }
      return { surface: 'open_ground', zone: null, safe: true, cushionType: null };
    },
    getNearestLandingZone(pos) {
      let best = null;
      let bestScore = Infinity;
      for (const z of landingZones) {
        if (z.y > pos.y + 8) continue;
        const hd = Math.hypot(z.x - pos.x, z.z - pos.z);
        const dy = Math.max(0, pos.y - z.y);
        const dist = Math.hypot(hd, dy);
        // Slightly prefer pads closer below/ahead
        const score = dist * (z.kind === 'temp' ? 0.92 : 1.0);
        if (score < bestScore) {
          bestScore = score;
          best = { zone: z, dist, horizDist: hd };
        }
      }
      return best;
    },
    getGearByZoneId(id) {
      return landingZones.find((z) => z.id === id)?.gearRef || null;
    },
  };
}

// High-detail deterministic organic stratified rock geometry (replaces 12-sided dodecahedrons!)
export function createOrganicRockGeometry(radius = 2.0, seed = 1.0) {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1.0 +
      0.16 * Math.sin(x * 1.15 + seed * 2.3) * Math.cos(z * 0.95 - seed) +
      0.10 * Math.sin(y * 2.8 + x * 0.6) +
      0.06 * Math.cos(z * 2.1 + y * 1.7);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

// Blender-modeled cushioned landing gear (Landing_Airbag / Landing_CatchNet + Windsock + BeaconPods).
// Supports live morph compression via setCompression(0..1).
export function createLandingGearSet(spec, landingGearAsset, world = null) {
  const {
    x = 0,
    baseY = 0,
    z = 0,
    yaw = 0,
    cushionType = 'airbag',
    scale = 1.0,
    addWindsock = true,
    addBeacons = true,
  } = spec;
  const g = new THREE.Group();
  g.name = cushionType === 'net' ? 'Landing_CatchNet_Set' : 'Landing_Airbag_Set';
  g.position.set(x, baseY, z);
  g.rotation.y = yaw;

  const morphMeshes = [];
  const morphName = cushionType === 'net' ? 'Net_Sagged' : 'Cushion_Compressed';
  const partName = cushionType === 'net' ? 'Landing_CatchNet' : 'Landing_Airbag';

  const model = cloneNamedPart(landingGearAsset, partName);
  if (model) {
    model.scale.setScalar(scale);
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        morphMeshes.push(obj);
        obj.frustumCulled = false;
      }
    });
    g.add(model);
  }

  // Register accurate Jolt static cushion/net deck box matching visual top surface
  let topY = baseY + (cushionType === 'net' ? 5.9 * scale : 3.8 * scale);
  if (world) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    if (cushionType === 'net') {
      world.addStaticBox(x, baseY + 5.7 * scale, z, 14.0 * scale, 0.25, 14.0 * scale, q.x, q.y, q.z, q.w, 'net', 0.85, 0.25);
    } else {
      world.addStaticBox(x, baseY + 1.9 * scale, z, 12.0 * scale, 1.9 * scale, 15.0 * scale, q.x, q.y, q.z, q.w, 'cushion', 0.85, 0.18);
    }
  }

  // Blender Windsock & corner BeaconPods
  let windsock = null;
  if (addWindsock) {
    windsock = cloneNamedPart(landingGearAsset, 'Landing_Windsock');
    if (windsock) {
      const wx = cushionType === 'net' ? 16.5 * scale : 15.0 * scale;
      const wz = cushionType === 'net' ? -13.0 * scale : -13.5 * scale;
      windsock.position.set(wx, 0, wz);
      g.add(windsock);
    }
  }

  const beacons = [];
  if (addBeacons && cushionType === 'airbag') {
    const bx = 13.8 * scale;
    const bz = 16.2 * scale;
    for (const sx of [-bx, bx]) {
      for (const sz of [-bz, bz]) {
        const bp = cloneNamedPart(landingGearAsset, 'Landing_BeaconPod');
        if (bp) {
          bp.position.set(sx, 0, sz);
          g.add(bp);
          beacons.push(bp);
        }
      }
    }
  }

  function setCompression(amount) {
    const v = THREE.MathUtils.clamp(amount, 0, 1);
    for (const mesh of morphMeshes) {
      const idx = mesh.morphTargetDictionary?.[morphName];
      if (idx !== undefined && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[idx] = v;
      }
    }
  }

  return {
    group: g,
    topY,
    cushionType,
    setCompression,
    update(dt, time) {
      if (windsock) {
        windsock.rotation.y = Math.sin(time * 0.85 + x * 0.1) * 0.35 + 0.15;
      }
      if (beacons.length > 0) {
        const pulse = 0.85 + 0.25 * Math.pow(0.5 + 0.5 * Math.sin(time * 4.2 + z), 2);
        for (const b of beacons) b.scale.set(pulse, 1, pulse);
      }
    },
  };
}

// Visually unmistakable Intermediate Temporary Landing Zone pad with amber beacons & fluttering windsock!
export function createTempLandingPad(spec, textures = {}) {
  const { x = 0, y = 0, z = 0, halfW = 14, halfD = 22, surfaceStyle = 'helipad' } = spec;
  const g = new THREE.Group();
  g.position.set(x, y, z);

  const w = halfW * 2;
  const d = halfD * 2;
  const matDeck =
    surfaceStyle === 'timber'
      ? new THREE.MeshStandardMaterial({ map: textures.meadow, color: '#8f6c47', roughness: 0.88 })
      : surfaceStyle === 'snow'
        ? new THREE.MeshStandardMaterial({ map: textures.snowBasin, color: '#c8e3f2', roughness: 0.68 })
        : surfaceStyle === 'stone'
          ? new THREE.MeshStandardMaterial({ map: textures.fjordRock, color: '#9c988a', roughness: 0.92 })
          : new THREE.MeshStandardMaterial({ color: '#2b3440', map: textures.wetRoad || null, roughness: 0.78 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), matDeck);
  pad.position.y = -0.35;
  pad.receiveShadow = true;
  g.add(pad);

  // Crisp amber/white perimeter border strips & center "H" / touchdown chevron (ZERO pure red!)
  const borderMat = new THREE.MeshBasicMaterial({ color: '#f0b43a' });
  const whiteMat = new THREE.MeshBasicMaterial({ color: '#f0efe8' });
  for (const sx of [-halfW + 0.55, halfW - 0.55]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, d - 1.2), borderMat);
    s.position.set(sx, 0.04, 0);
    g.add(s);
  }
  for (const sz of [-halfD + 0.55, halfD - 0.55]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w - 1.2, 0.08, 0.45), borderMat);
    s.position.set(0, 0.04, sz);
    g.add(s);
  }
  // Center "H" marking
  const hScale = Math.min(halfW, halfD) * 0.42;
  for (const sx of [-hScale * 0.42, hScale * 0.42]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.09, hScale * 1.15), whiteMat);
    bar.position.set(sx, 0.05, 0);
    g.add(bar);
  }
  const cross = new THREE.Mesh(new THREE.BoxGeometry(hScale * 0.9, 0.09, 0.6), whiteMat);
  cross.position.set(0, 0.05, 0);
  g.add(cross);

  // 4 corner amber guide beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ffcb52' });
  const beacons = [];
  for (const sx of [-halfW + 0.6, halfW - 0.6]) {
    for (const sz of [-halfD + 0.6, halfD - 0.6]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.38, 10), beaconMat);
      pod.position.set(sx, 0.2, sz);
      g.add(pod);
      beacons.push(pod);
    }
  }

  // Tall corner pole mast + animated segmented amber/white fluttering windsock
  const poleX = halfW - 1.2;
  const poleZ = -halfD + 1.2;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8),
    new THREE.MeshStandardMaterial({ color: '#3b424c', roughness: 0.5, metalness: 0.7 })
  );
  pole.position.set(poleX, 3.1, poleZ);
  g.add(pole);

  const sockPivot = new THREE.Group();
  sockPivot.position.set(poleX, 5.95, poleZ);
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42 - i * 0.06, 0.36 - i * 0.06, 0.62, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#f09c2b' : '#f2f0e8', side: THREE.DoubleSide })
    );
    seg.rotation.z = Math.PI * 0.5;
    seg.position.x = 0.38 + i * 0.60;
    sockPivot.add(seg);
  }
  g.add(sockPivot);

  return {
    group: g,
    update(dt, time) {
      const pulse = 0.75 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(time * 4.5), 2);
      for (const b of beacons) b.scale.set(pulse, 1, pulse);
      sockPivot.rotation.y = Math.sin(time * 0.9 + x) * 0.45 + 0.2;
      sockPivot.rotation.z = Math.sin(time * 3.8 + z) * 0.09 - 0.12;
    },
  };
}

// Soft billowing sprite clouds that never show hard polygonal faces or orange capsule artifacts
export function createCloudLayer(y, count, spread, colorHex = '#fff5e8', cloudTex = null, minClearX = 85) {
  const cloudGroup = new THREE.Group();
  const mat = new THREE.SpriteMaterial({
    map: cloudTex,
    color: colorHex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  for (let i = 0; i < count; i++) {
    const sp = new THREE.Sprite(mat);
    const a = (i / count) * Math.PI * 2 + Math.sin(i * 4.7) * 0.6;
    const side = i % 2 === 0 ? -1 : 1;
    // Keep flight corridor centered around x = 0 completely clear of giant clouds!
    const r = minClearX + ((i * 119) % spread);
    const x = side * r + Math.cos(a) * 45;
    const z = -220 - ((i * 93) % 980);
    const cy = y + Math.sin(i * 2.9) * 38;
    const sc = 95 + (i % 6) * 34;
    sp.position.set(x, cy, z);
    sp.scale.set(sc * 1.9, sc * 0.82, 1);
    cloudGroup.add(sp);
  }
  return cloudGroup;
}

export class RouteManager {
  constructor(scene, joltWorld, textures, landingGear = null) {
    this.scene = scene;
    this.world = joltWorld;
    this.textures = textures;
    this.landingGear = landingGear;
    this.current = null;
    this.group = new THREE.Group();
    this.scene.add(this.group);
  }

  setLandingGear(asset) {
    this.landingGear = asset;
  }

  disposeCurrent() {
    if (this.current?.dispose) {
      this.current.dispose();
    }
    this.world.removeRouteBodies();

    const geometries = new Set();
    const materials = new Set();
    this.group.traverse((obj) => {
      if (obj.isInstancedMesh) {
        obj.dispose();
      }
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
        else materials.add(obj.material);
      }
    });
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    geometries.forEach((g) => {
      if (!g.userData?.sharedAsset) g.dispose();
    });
    materials.forEach((m) => {
      if (!m.userData?.sharedAsset) m.dispose();
    });
    this.current = null;
  }

  load(routeId, quality = 'high', assets = {}) {
    this.disposeCurrent();
    const builder = BUILDERS[routeId] || BUILDERS.fjord;
    this.current = builder({
      group: this.group,
      world: this.world,
      textures: this.textures,
      quality,
      assets,
      landingGear: this.landingGear,
    });
    return this.current;
  }
}
