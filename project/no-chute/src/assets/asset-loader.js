// Offline GLB Hero & Route Asset Loader for NO CHUTE (zero external requests).
// Caches each GLB by URL so switching routes never re-fetches or disposes shared GPU buffers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const HERO_PATHS = {
  pilot: './assets/models/pilot.glb',
  pack: './assets/models/pack.glb',
  canopy: './assets/models/canopy.glb',
  exitPlane: './assets/models/exit_plane.glb',
  pickupPlane: './assets/models/pickup_plane.glb',
  landingGear: './assets/models/landing_gear.glb',
};

const ROUTE_ASSET_PATHS = {
  fjord: {
    rockKit: './assets/models/fjord_rock_kit.glb',
    stoneArch: './assets/models/fjord_stone_arch.glb',
    portaledge: './assets/models/fjord_portaledge.glb',
    fishingBoat: './assets/models/fjord_fishing_boat.glb',
    villageKit: './assets/models/fjord_village_kit.glb',
    foliageKit: './assets/models/fjord_foliage_kit.glb',
    sheep: './assets/models/fjord_sheep.glb',
  },
  canyon: {
    kit: './assets/models/canyon_kit.glb',
  },
  storm: {
    kit: './assets/models/storm_kit.glb',
  },
  city: {
    kit: './assets/models/city_kit.glb',
  },
  glacier: {
    kit: './assets/models/glacier_kit.glb',
  },
  sinkhole: {
    kit: './assets/models/sinkhole_kit.glb',
  },
};

const _loader = new GLTFLoader();
const _glbCache = new Map();
const _routeAssetCache = new Map();

function _configureTexture(tex, anisotropy) {
  if (!tex) return;
  tex.anisotropy = anisotropy;
}

function _isEmissiveOrGlassMaterial(mats) {
  return mats.some((m) => {
    if (!m) return false;
    if (m.transparent) return true;
    const mn = m.name || '';
    return (
      mn.includes('Lamp') ||
      mn.includes('Beacon') ||
      mn.includes('PropDisc') ||
      mn.includes('WindowWarm') ||
      mn.includes('LanternWarm') ||
      mn.includes('Emissive') ||
      mn.includes('Glass')
    );
  });
}

function _prepareScene(root, { isPlaneInterior = false, isRouteAsset = false } = {}) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;

    const isCol = obj.name.endsWith('_Col') || Boolean(obj.parent?.name?.endsWith('_Col'));
    if (isCol) {
      obj.visible = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      if (obj.geometry) {
        obj.geometry.userData = { ...(obj.geometry.userData || {}), sharedAsset: true };
      }
      return;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const noShadowCast = _isEmissiveOrGlassMaterial(mats);

    obj.castShadow = !noShadowCast && !isPlaneInterior;
    obj.receiveShadow = !noShadowCast;

    // Skinned meshes & morph-target meshes must never get frustum-culled prematurely
    if (obj.isSkinnedMesh || (obj.morphTargetInfluences && obj.morphTargetInfluences.length > 0)) {
      obj.frustumCulled = false;
    }

    if (obj.geometry) {
      obj.geometry.userData = { ...(obj.geometry.userData || {}), sharedAsset: true };
    }

    for (const m of mats) {
      if (!m) continue;
      m.userData = { ...(m.userData || {}), sharedAsset: true };
      const aniso = isRouteAsset ? 4 : 4;
      _configureTexture(m.map, aniso);
      _configureTexture(m.normalMap, aniso);
      _configureTexture(m.roughnessMap, aniso);
      _configureTexture(m.metalnessMap, aniso);
      _configureTexture(m.emissiveMap, aniso);
    }
  });
  return root;
}

async function _loadSingleGlb(url, opts) {
  if (_glbCache.has(url)) return _glbCache.get(url);
  const gltf = await _loader.loadAsync(url);
  const scene = _prepareScene(gltf.scene, opts);
  _glbCache.set(url, scene);
  return scene;
}

export async function loadHeroAssets(onProgress) {
  const keys = Object.keys(HERO_PATHS);
  let loaded = 0;

  onProgress?.(`Loading 3D models (0/${keys.length})…`);

  const entries = await Promise.all(
    keys.map(async (key) => {
      const scene = await _loadSingleGlb(HERO_PATHS[key], { isPlaneInterior: key === 'exitPlane' });
      loaded += 1;
      onProgress?.(`Loading 3D models (${loaded}/${keys.length})…`);
      return [key, scene];
    })
  );

  return Object.fromEntries(entries);
}

export async function loadRouteAssets(routeId, onProgress) {
  if (_routeAssetCache.has(routeId)) return _routeAssetCache.get(routeId);

  const spec = ROUTE_ASSET_PATHS[routeId];
  if (!spec) return {};

  const keys = Object.keys(spec);
  let loaded = 0;
  let allOk = true;
  if (keys.length > 0) {
    onProgress?.(`Loading ${routeId} assets (0/${keys.length})…`);
  }

  const entries = await Promise.all(
    keys.map(async (key) => {
      try {
        const scene = await _loadSingleGlb(spec[key], { isRouteAsset: true });
        loaded += 1;
        onProgress?.(`Loading ${routeId} assets (${loaded}/${keys.length})…`);
        return [key, scene];
      } catch (err) {
        allOk = false;
        console.warn(`Optional route asset missing (${spec[key]}):`, err?.message || err);
        return [key, null];
      }
    })
  );

  const result = Object.fromEntries(entries);
  if (allOk) {
    _routeAssetCache.set(routeId, result);
  }
  return result;
}

export function cloneNamedPart(root, name) {
  if (!root) return null;
  const part = root.getObjectByName(name);
  if (!part) return null;
  const cloned = part.clone(true);
  cloned.traverse((obj) => {
    if (!obj.isMesh) return;
    if (obj.geometry) {
      obj.geometry.userData = { ...(obj.geometry.userData || {}), sharedAsset: true };
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m) m.userData = { ...(m.userData || {}), sharedAsset: true };
    }
  });
  return cloned;
}

// Builds a THREE.Group containing one InstancedMesh per material primitive inside a named GLB part.
export function createInstancedPart(root, name, matrices, { castShadow = true, receiveShadow = true } = {}) {
  if (!root || !matrices || matrices.length === 0) return null;
  const part = root.getObjectByName(name);
  if (!part) return null;

  part.updateMatrixWorld(true);
  const invPartWorld = new THREE.Matrix4().copy(part.matrixWorld).invert();
  const group = new THREE.Group();
  group.name = `${name}_Instanced`;

  const relMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();

  part.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    relMat.multiplyMatrices(invPartWorld, obj.matrixWorld);

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const noShadowCast = _isEmissiveOrGlassMaterial(mats);
    obj.geometry.userData = { ...(obj.geometry.userData || {}), sharedAsset: true };
    for (const m of mats) {
      if (m) m.userData = { ...(m.userData || {}), sharedAsset: true };
    }

    const inst = new THREE.InstancedMesh(obj.geometry, obj.material, matrices.length);
    inst.castShadow = castShadow && !noShadowCast;
    inst.receiveShadow = receiveShadow && !noShadowCast;

    for (let i = 0; i < matrices.length; i++) {
      finalMat.multiplyMatrices(matrices[i], relMat);
      inst.setMatrixAt(i, finalMat);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  });

  return group.children.length > 0 ? group : null;
}

// Extracts world-space triangles from a THREE.Object3D hierarchy and registers a Jolt static mesh.
export function addStaticMeshFromObject(world, obj3d, tag = 'rock', friction = 0.55, restitution = 0.22) {
  if (!world || !obj3d) return null;
  obj3d.updateMatrixWorld(true);

  const positions = [];
  const indices = [];
  const v = new THREE.Vector3();
  let vertOffset = 0;

  obj3d.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const posAttr = obj.geometry.attributes.position;
    const wm = obj.matrixWorld;

    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(wm);
      positions.push(v.x, v.y, v.z);
    }

    const idxAttr = obj.geometry.index;
    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i++) {
        indices.push(vertOffset + idxAttr.getX(i));
      }
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        indices.push(vertOffset + i);
      }
    }
    vertOffset += posAttr.count;
  });

  if (positions.length < 9 || indices.length < 3) return null;
  return world.addStaticMesh(positions, indices, tag, friction, restitution);
}
