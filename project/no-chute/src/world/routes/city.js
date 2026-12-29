// Route 04: CITY AFTER RAIN (Leading color: Wet Indigo Night & Warm Amber)
// Zero tower/bridge/terrace clipping, grounded atrium podium under sloped glass roof,
// 6-lane rain-slick wet boulevard, amber streetlamps, canal cross-cut & dense horizon skyline.
import * as THREE from 'three';
import { cloneNamedPart, createInstancedPart } from '../../assets/asset-loader.js';
import { createDistantMountainRing, createLandingGearSet, createLandingZoneAPI } from '../route-manager.js';

function _makeConcretePlazaTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#182030';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 48);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCityRoute({ group, world, textures, assets = {}, landingGear = null }) {
  const kit = assets.kit || null;
  const disposables = [];
  const bridgeZ = -840;
  const terraceZ = -308; // Matches avenue tower i=3 center exactly!
  const roofZ = -580;

  // 360° nocturnal metropolitan skyline horizon ring (zero blank horizon void!)
  const cityRing = createDistantMountainRing(3800, -40, '#1c2a42', 980, null, {
    mapTex: textures.citySkyline,
    emissiveMap: textures.citySkyline,
    emissiveColor: '#ffd796',
    emissiveIntensity: 0.45,
    flatTop: true,
    noVertexTint: true,
    singleLayer: true,
    centerFactor: 0.42,
  });
  cityRing.position.z = -1000;
  group.add(cityRing);

  // Vast textured city concrete plaza floor covering max-glide radius
  const plazaTex = _makeConcretePlazaTex();
  disposables.push(plazaTex);
  const plaza = new THREE.Mesh(
    new THREE.PlaneGeometry(5600, 6800),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.32, metalness: 0.35 })
  );
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, -0.1, -1350);
  plaza.receiveShadow = true;
  group.add(plaza);
  world.addStaticBox(0, -1, -1350, 2800, 1, 3400, 0, 0, 0, 1, 'asphalt');

  // Crisp 6-lane rain-slick night boulevard down center avenue
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.wetRoad,
    roughness: 0.14,
    metalness: 0.48,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(92, 4200), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, -1450);
  road.receiveShadow = true;
  group.add(road);

  // Dark wet cross-canal passing cleanly underneath the illuminated arch bridge
  const canal = new THREE.Mesh(
    new THREE.PlaneGeometry(960, 160),
    new THREE.MeshStandardMaterial({
      map: textures.oceanWaves,
      color: '#18324a',
      roughness: 0.08,
      metalness: 0.65,
    })
  );
  canal.rotation.x = -Math.PI / 2;
  canal.position.set(0, 0.05, -905);
  group.add(canal);

  const towerLists = {
    City_Tower_Supertall: [],
    City_Tower_Diagrid: [],
    City_Tower_ArtDeco: [],
    City_Tower_Cantilever: [],
  };
  const towerNames = Object.keys(towerLists);
  const dummy = new THREE.Object3D();

  let terraceHost = { x: -70, z: terraceZ, h: 320 };

  for (let i = 0; i < 34; i++) {
    const z = -80 - i * 76;
    const isBridgeRow = Math.abs(z - bridgeZ) < 42;
    for (const s of [-1, 1]) {
      let w = 40 + ((i * 11) % 18);
      let h = 300 + ((i * 107 + (s > 0 ? 55 : 0)) % 420);
      let d = 44 + ((i * 7) % 16);
      let x = s * (50 + w * 0.5 + (i % 2) * 8);

      if (isBridgeRow) {
        x = s * (102 + w * 0.4);
      }

      if (i === 3 && s === -1) {
        h = 320;
        w = 40;
        d = 46;
        x = -70;
        terraceHost = { x, z, h };
      }

      if (!(s === 1 && Math.abs(z - roofZ) < 46) && kit) {
        const pick = (i === 3 && s === -1)
          ? 'City_Tower_ArtDeco'
          : towerNames[(i + (s > 0 ? 1 : 0)) % towerNames.length];
        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, ((i % 4) * Math.PI) * 0.5, 0);
        dummy.scale.set(w / 40, h / 205, d / 44);
        dummy.updateMatrix();
        towerLists[pick].push(dummy.matrix.clone());
        world.addStaticBox(x, h * 0.5, z, w * 0.5, h * 0.5, d * 0.5, 0, 0, 0, 1, 'building');
      }

      // Outer skyline district rows filling both flanks across full max-glide width (out to ±520)
      if (kit) {
        for (const ring of [0, 1, 2]) {
          const w2 = 52 + ((i * 17 + ring * 13) % 24);
          const h2 = 340 + ((i * 131 + ring * 97 + (s > 0 ? 80 : 20)) % 460);
          const x2 = s * (145 + ring * 145 + (i % 3) * 32);
          const z2 = z - 24 - ring * 18;
          dummy.position.set(x2, 0, z2);
          dummy.rotation.set(0, ((i + ring) % 4) * Math.PI * 0.5, 0);
          dummy.scale.set(w2 / 40, h2 / 205, 1.15);
          dummy.updateMatrix();
          towerLists[towerNames[(i + ring * 2) % towerNames.length]].push(dummy.matrix.clone());
        }
      }
    }
  }

  // Far horizon downtown cluster closing max-glide vanishing point (-2650 -> -3150)
  if (kit) {
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 20; i++) {
        const hx = -640 + i * 68 + (row % 2) * 28;
        const hz = -2650 - row * 230 - (i % 3) * 45;
        const hh = 260 + ((i * 97 + row * 61) % 420);
        dummy.position.set(hx, 0, hz);
        dummy.rotation.set(0, ((i + row) % 4) * Math.PI * 0.5, 0);
        dummy.scale.set(1.35, hh / 205, 1.35);
        dummy.updateMatrix();
        towerLists[towerNames[(i + row) % towerNames.length]].push(dummy.matrix.clone());
      }
    }
    for (const tName of towerNames) {
      const inst = createInstancedPart(kit, tName, towerLists[tName], { castShadow: false, receiveShadow: false });
      if (inst) group.add(inst);
    }
  }

  // Blender-modeled curved cantilevered boulevard streetlamps (zero pure red!)
  const lampMats = [];
  for (let z = -60; z > -1960; z -= 48) {
    if (Math.abs(z - bridgeZ) < 28 || Math.abs(z + 965) < 32) continue;
    for (const s of [-1, 1]) {
      dummy.position.set(s * 39, 0, z);
      dummy.rotation.set(0, s > 0 ? Math.PI : 0, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      lampMats.push(dummy.matrix.clone());
    }
  }
  const lampInst = kit ? createInstancedPart(kit, 'City_Streetlamp', lampMats, { castShadow: false, receiveShadow: false }) : null;
  if (lampInst) group.add(lampInst);

  // Rooftop dinner terrace seated FLUSH on top of host skyscraper (i=3 left!)
  const terraceModel = cloneNamedPart(kit, 'City_DinnerTerrace');
  const guestHeads = [];
  const guestMat = new THREE.MeshStandardMaterial({ color: '#1a202c', roughness: 0.7 });
  if (terraceModel) {
    terraceModel.position.set(terraceHost.x, terraceHost.h + 1.0, terraceHost.z);
    group.add(terraceModel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const head = cloneNamedPart(kit, 'City_GuestHead') || new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), guestMat);
      head.position.set(terraceHost.x + Math.cos(a) * 3.1, terraceHost.h + 4.35, terraceHost.z - Math.sin(a) * 3.1);
      group.add(head);
      guestHeads.push(head);
    }
  }

  // Grounded Atrium Podium + sloped wet glass skylight roof at right side (z = -580)
  const podiumModel = cloneNamedPart(kit, 'City_AtriumPodium');
  if (podiumModel) {
    podiumModel.position.set(58, 0, roofZ);
    group.add(podiumModel);
  }
  const skylightModel = cloneNamedPart(kit, 'City_GlassSkylight');
  if (skylightModel) {
    skylightModel.position.set(58, 194, roofZ);
    skylightModel.rotation.x = 0.42;
    group.add(skylightModel);
  }
  const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, 0, 0));
  world.addStaticBox(58, 194, roofZ, 17, 1, 38, rq.x, rq.y, rq.z, rq.w, 'glass');
  world.addStaticBox(58, 92, roofZ, 17, 92, 37, 0, 0, 0, 1, 'building');

  // Illuminated parabolic arch bridge spanning cleanly over cross-canal! (z = -840)
  const bridgeModel = cloneNamedPart(kit, 'City_ArchBridge');
  if (bridgeModel) {
    bridgeModel.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.name === 'CityAmberEmissive') {
          m.emissive.set('#e8a83c');
          m.emissiveIntensity = 0.92; // Crisp warm amber without blowing out hanger cables
        } else if (m.name === 'CityConcreteWet' && !m.map) {
          m.map = plazaTex;
          m.needsUpdate = true;
        }
      }
    });
    bridgeModel.position.set(0, 0, bridgeZ);
    group.add(bridgeModel);
  }
  world.addStaticBox(0, 62, bridgeZ, 54, 2.25, 11, 0, 0, 0, 1, 'steel');
  for (const s of [-1, 1]) {
    world.addStaticBox(s * 42, 31, bridgeZ, 5, 33, 10, 0, 0, 0, 1, 'steel');
  }
  // Solid Jolt arch ribs along the parabolic bridge span so flying into the arch crashes!
  for (const t of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
    const ax = t * 44;
    const ay = 62 + (1 - t * t) * 44;
    for (const sz of [-9.6, 9.6]) {
      world.addStaticBox(ax, ay, bridgeZ + sz, 6.2, 2.0, 1.8, 0, 0, 0, 1, 'steel');
    }
  }

  // Blender-modeled moving night traffic sedans & SUVs (zero pure red!)
  const carCount = 60;
  const carData = [];
  const sedanInit = [];
  const suvInit = [];
  for (let i = 0; i < carCount; i++) {
    const isSuv = i % 2 === 1;
    const lane = i % 2 === 0 ? -7 - (i % 3) * 6.5 : 7 + (i % 3) * 6.5;
    const z = -i * 26;
    const speed = (i % 2 === 0 ? -1 : 1) * (16 + (i % 5) * 3.5);
    carData.push({ lane, z, speed, isSuv, slot: isSuv ? suvInit.length : sedanInit.length });
    dummy.position.set(lane, 0, z);
    dummy.rotation.set(0, speed < 0 ? 0 : Math.PI, 0);
    dummy.scale.setScalar(1.25);
    dummy.updateMatrix();
    if (isSuv) suvInit.push(dummy.matrix.clone());
    else sedanInit.push(dummy.matrix.clone());
  }
  const carsA = kit ? createInstancedPart(kit, 'City_Car_Sedan', sedanInit, { castShadow: false, receiveShadow: false }) : null;
  const carsB = kit ? createInstancedPart(kit, 'City_Car_SUV', suvInit, { castShadow: false, receiveShadow: false }) : null;
  if (carsA) group.add(carsA);
  if (carsB) group.add(carsB);

  const landCenterZ = -1180;

  // Natural grounded waterfront steel barge moored in canal at z = -965
  const barge = cloneNamedPart(kit, 'City_WaterfrontBarge');
  if (barge) {
    barge.position.set(0, 0, -965);
    group.add(barge);
  }
  world.addStaticBox(0, 0.9, -965, 17, 0.9, 24, 0, 0, 0, 1, 'carrier');

  // Blender cushioned landing sets (Airbags on Rooftop & Canal Barge, CatchNet at Downtown Plaza!)
  const roofGear = createLandingGearSet({
    x: terraceHost.x,
    baseY: terraceHost.h + 1.5,
    z: terraceHost.z,
    cushionType: 'airbag',
    scale: 0.72,
    addBeacons: false,
  }, landingGear, world);
  group.add(roofGear.group);

  const bargeGear = createLandingGearSet({
    x: 0,
    baseY: 1.8,
    z: -965,
    cushionType: 'airbag',
    scale: 0.85,
  }, landingGear, world);
  group.add(bargeGear.group);

  const plazaGear = createLandingGearSet({
    x: 0,
    baseY: 0.05,
    z: landCenterZ,
    cushionType: 'net',
    scale: 1.0,
  }, landingGear, world);
  group.add(plazaGear.group);

  const tempPads = [roofGear, bargeGear, plazaGear];
  const landingZones = [
    { id: 'canal_pad', name: 'Canal Barge Airbag', kind: 'temp', x: 0, y: bargeGear.topY, z: -965, halfW: 12, halfD: 15, cushionType: 'airbag', gearRef: bargeGear },
    { id: 'rooftop_pad', name: 'Rooftop Dinner Airbag', kind: 'temp', x: terraceHost.x, y: roofGear.topY, z: terraceHost.z, halfW: 10, halfD: 12, cushionType: 'airbag', gearRef: roofGear },
    { id: 'avenue_plaza', name: 'Downtown Catch Net', kind: 'main', x: 0, y: plazaGear.topY, z: landCenterZ, halfW: 16, halfD: 16, cushionType: 'net', gearRef: plazaGear },
  ];

  const lzApi = createLandingZoneAPI(landingZones, null);

  return {
    id: 'city',
    spawnPos: new THREE.Vector3(0, 860, 0),
    spawnYaw: 0,
    landingCenter: new THREE.Vector3(0, plazaGear.topY, landCenterZ),
    landingY: plazaGear.topY,
    ...lzApi,
    getGroundHeight(x, z) {
      if (Math.abs(x - terraceHost.x) <= 14 && Math.abs(z - terraceHost.z) <= 14) return roofGear.topY;
      if (Math.abs(x) <= 12 && Math.abs(z + 965) <= 15) return bargeGear.topY;
      if (Math.abs(x) <= 16 && Math.abs(z - landCenterZ) <= 16) return plazaGear.topY;
      return 0.02;
    },
    getPackGuidePoint(routeTime, pilotPos, out) {
      if (pilotPos.z < roofZ + 110 && pilotPos.z > roofZ - 80 && pilotPos.y < 290 && pilotPos.y > 160) {
        out.set(22, 198 + Math.sin((pilotPos.z - roofZ) * 0.02) * 14, pilotPos.z - 20);
      } else {
        out.set(Math.sin(routeTime * 0.5) * 10, Math.max(38, pilotPos.y - 10), Math.max(landCenterZ + 90, pilotPos.z - 22));
      }
    },
    constrainPilot(pos, vel) {
      // Wide outer skyline boundary only so avenue skyscrapers & bridges genuinely collide!
      if (pos.x < -210) { pos.x = -210; if (vel.x < 0) vel.x *= -0.35; }
      if (pos.x > 210) { pos.x = 210; if (vel.x > 0) vel.x *= -0.35; }
    },
    getWindAt() {
      return null;
    },
    update(dt, time, pilotPos) {
      const updateCarGroup = (grp, isSuv) => {
        if (!grp) return;
        for (const child of grp.children) {
          if (!child.isInstancedMesh) continue;
          for (let i = 0; i < carData.length; i++) {
            const c = carData[i];
            if (c.isSuv !== isSuv) continue;
            dummy.position.set(c.lane, 0, c.z);
            dummy.rotation.set(0, c.speed < 0 ? 0 : Math.PI, 0);
            dummy.scale.setScalar(1.25);
            dummy.updateMatrix();
            child.setMatrixAt(c.slot, dummy.matrix);
          }
          child.instanceMatrix.needsUpdate = true;
        }
      };
      for (let i = 0; i < carCount; i++) {
        const c = carData[i];
        c.z += c.speed * dt;
        if (c.z < -1950) c.z = -10;
        if (c.z > -5) c.z = -1900;
      }
      updateCarGroup(carsA, false);
      updateCarGroup(carsB, true);

      for (let i = 0; i < guestHeads.length; i++) {
        guestHeads[i].lookAt(pilotPos);
      }
      for (const p of tempPads) p.update(dt, time);

      return { sprayVeil: 0, rain: 0.36, rainTint: '#ffd694', lightning: 0, inWaterMute: false };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
