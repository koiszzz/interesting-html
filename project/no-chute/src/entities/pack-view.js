// The ONLY pure red (#ff1e1a) hero object in the world, driven by Blender pack.glb:
// - Uses exported GrabAnchor, BeaconAnchor, and RibbonAnchor sockets directly
// - Pulses PackBeaconEmissive for selective HDR bloom + crisp subtle halo sprite
// - 20-segment trailing pure red ribbon anchored to the metal eyelet
// - Mounts flush on pilotRig.backPackMount with rotation (0, 0, 0)
import * as THREE from 'three';

const RIBBON_SEGMENTS = 20;

export class PackView {
  constructor(scene, packAsset) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.time = 0;

    // Mount Blender pack.glb (inner lumbar pads at -Z, outer red chevron face at +Z)
    this.model = packAsset;
    this.root.add(this.model);

    this.grabAnchor = this.model.getObjectByName('GrabAnchor') || this._makeFallbackAnchor(0, 0.356, 0.012);
    this.beaconAnchor = this.model.getObjectByName('BeaconAnchor') || this._makeFallbackAnchor(0, 0.128, 0.156);
    this.ribbonAnchor = this.model.getObjectByName('RibbonAnchor') || this._makeFallbackAnchor(0.165, -0.278, 0.098);

    // Find beacon emissive material & keep pure red visibility on shadow side subtle
    this.beaconMat = null;
    this.redMats = [];
    this.model.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.name === 'PackBeaconEmissive') {
          this.beaconMat = m;
        } else if (m.name === 'PackCorduraRed') {
          m.emissive.set('#2e0403');
          m.emissiveIntensity = 0.03;
          this.redMats.push(m);
        }
      }
    });

    // Blinking pure red beacon light & refined halo placed right at BeaconAnchor
    this.beaconLight = new THREE.PointLight('#ff2420', 10, 14, 2);
    this.beaconAnchor.getWorldPosition(this.beaconLight.position);
    this.root.updateMatrixWorld(true);
    this.beaconLight.position.copy(this.beaconAnchor.position);
    this.beaconLight.position.z += 0.12;
    this.root.add(this.beaconLight);

    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 64;
    haloCanvas.height = 64;
    const hctx = haloCanvas.getContext('2d');
    const grad = hctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,48,38,0.92)');
    grad.addColorStop(0.28, 'rgba(255,20,20,0.38)');
    grad.addColorStop(1, 'rgba(255,0,0,0)');
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 64, 64);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    this.haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.haloSprite = new THREE.Sprite(this.haloMat);
    this.haloSprite.scale.set(1.6, 1.6, 1);
    this.haloSprite.position.copy(this.beaconAnchor.position);
    this.haloSprite.position.z += 0.04;
    this.root.add(this.haloSprite);

    // Long pure red trailing ribbon (20-segment chain) attached to RibbonAnchor
    this.ribbonNodes = [];
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      this.ribbonNodes.push(new THREE.Vector3(0, 900, -10 + i * 0.22));
    }
    this.ribbonGeo = new THREE.BufferGeometry();
    const rVerts = new Float32Array(RIBBON_SEGMENTS * 2 * 3);
    const rIdx = [];
    for (let i = 0; i < RIBBON_SEGMENTS - 1; i++) {
      const a = i * 2;
      rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(rVerts, 3));
    this.ribbonGeo.setIndex(rIdx);
    this.ribbonMat = new THREE.MeshStandardMaterial({
      color: '#ff1e1a',
      emissive: '#b8100c',
      emissiveIntensity: 0.18,
      roughness: 0.52,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
    });
    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.scene.add(this.ribbonMesh);

    this._anchorWorld = new THREE.Vector3();
    this._sideVec = new THREE.Vector3();
    this._localGrab = this.grabAnchor.position.clone();
  }

  _makeFallbackAnchor(x, y, z) {
    const a = new THREE.Object3D();
    a.position.set(x, y, z);
    this.root.add(a);
    return a;
  }

  getGrabAnchorLocal(out = new THREE.Vector3()) {
    return out.copy(this._localGrab);
  }

  getGrabAnchorWorld(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.grabAnchor.getWorldPosition(out);
  }

  resetRibbon(pos) {
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      this.ribbonNodes[i].set(pos.x, pos.y + i * 0.1, pos.z + i * 0.22);
    }
  }

  attachToParent(parent) {
    parent.add(this.root);
    this.root.position.set(0, 0, 0);
    // pack.glb inner pads face -Z and outer red chevron faces +Z -> identity rotation mounts flush!
    this.root.rotation.set(0, 0, 0);
    this.ribbonMesh.visible = false;
    this.beaconLight.intensity = 0.0;
    this.haloMat.opacity = 0.0;
    this.haloSprite.visible = false;
    if (this.beaconMat) this.beaconMat.emissiveIntensity = 0.45;
  }

  detachToScene() {
    this.scene.add(this.root);
    this.ribbonMesh.visible = true;
    this.haloSprite.visible = true;
    this.haloSprite.scale.set(1.2, 1.2, 1);
  }

  update(dt, pos, quat, vel, attached = false, stormBoost = 1) {
    this.time += dt;
    if (!attached) {
      this.root.position.copy(pos);
      this.root.quaternion.copy(quat);
    }

    const blink = Math.pow(0.5 + 0.5 * Math.sin(this.time * 7.8), 3.0);
    if (attached) {
      if (this.beaconMat) {
        this.beaconMat.emissiveIntensity = 0.35 + blink * 0.65;
      }
      this.beaconLight.intensity = 0.0;
      this.haloMat.opacity = 0.0;
      this.haloSprite.visible = false;
      return;
    }
    this.haloSprite.visible = true;

    if (this.beaconMat) {
      this.beaconMat.emissiveIntensity = (2.2 + blink * 5.8) * Math.min(1.5, stormBoost);
    }
    this.beaconLight.intensity = (3.5 + blink * 9.5) * stormBoost;
    this.haloMat.opacity = 0.22 + blink * 0.32;
    const hScale = (0.95 + blink * 0.75) * Math.min(1.35, stormBoost);
    this.haloSprite.scale.set(hScale, hScale, 1);

    this.root.updateMatrixWorld(true);
    this.ribbonAnchor.getWorldPosition(this._anchorWorld);
    this.ribbonNodes[0].copy(this._anchorWorld);

    const segLen = 0.25;
    const dragX = -vel.x * 0.03;
    const dragY = -vel.y * 0.03 + 0.12;
    const dragZ = -vel.z * 0.03;

    for (let i = 1; i < RIBBON_SEGMENTS; i++) {
      const prev = this.ribbonNodes[i - 1];
      const cur = this.ribbonNodes[i];
      cur.x += (dragX + Math.sin(this.time * 24 + i * 0.8) * 0.06) * dt * 8;
      cur.y += (dragY + Math.cos(this.time * 19 + i * 0.9) * 0.05) * dt * 8;
      cur.z += dragZ * dt * 8;

      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const dz = cur.z - prev.z;
      const dist = Math.hypot(dx, dy, dz) || 0.001;
      const s = segLen / dist;
      cur.x = prev.x + dx * s;
      cur.y = prev.y + dy * s;
      cur.z = prev.z + dz * s;
    }

    const rPos = this.ribbonGeo.attributes.position.array;
    let p = 0;
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      const n = this.ribbonNodes[i];
      const w = (1 - i / RIBBON_SEGMENTS) * 0.065 + 0.012;
      const wave = Math.sin(this.time * 16 + i * 0.7);
      this._sideVec.set(Math.cos(wave) * w, Math.sin(wave) * w * 0.6, 0);
      rPos[p++] = n.x - this._sideVec.x;
      rPos[p++] = n.y - this._sideVec.y;
      rPos[p++] = n.z;
      rPos[p++] = n.x + this._sideVec.x;
      rPos[p++] = n.y + this._sideVec.y;
      rPos[p++] = n.z;
    }
    this.ribbonGeo.attributes.position.needsUpdate = true;
  }
}
