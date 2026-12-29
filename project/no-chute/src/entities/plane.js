// Both aircraft driven by Blender GLB hero assets:
// 1. Exit Cargo Plane interior (exit_plane.glb) with glowing green caged exit lamps & warm overhead bloom.
// 2. Twin-prop Pickup Plane (pickup_plane.glb) with spinning Prop_L/Prop_R discs & HookAnchor cable.
import * as THREE from 'three';

export class ExitPlane {
  constructor(scene, exitPlaneAsset) {
    this.root = new THREE.Group();
    scene.add(this.root);

    this.model = exitPlaneAsset;
    this.root.add(this.model);

    // Boost emissive lamp materials for crisp selective HDR bloom
    this.model.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.name === 'ExitLampGreen') {
          m.emissive.set('#2dff8a');
          m.emissiveIntensity = 3.2;
        } else if (m.name === 'CabinLampWarm') {
          m.emissive.set('#ffe2b0');
          m.emissiveIntensity = 2.0;
        }
      }
    });

    // Real-time cabin lights matching the Blender lamp sockets
    for (const s of [-1, 1]) {
      const gLight = new THREE.PointLight('#5cffaa', 16, 10, 2);
      gLight.position.set(s * 1.65, 1.56, -1.35);
      this.root.add(gLight);
    }

    const cabinLight = new THREE.PointLight('#ffe4bc', 34, 14, 2);
    cabinLight.position.set(0, 2.85, 0.15);
    this.root.add(cabinLight);

    const backFill = new THREE.PointLight('#d8eaff', 22, 12, 2);
    backFill.position.set(0, 2.0, -2.6);
    this.root.add(backFill);

    this.root.visible = false;
  }

  place(pos, yaw = 0) {
    this.root.position.copy(pos);
    this.root.rotation.set(0, yaw, 0);
    this.root.visible = true;
  }

  hide() {
    this.root.visible = false;
  }
}

export class PickupPlane {
  constructor(scene, pickupPlaneAsset) {
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);

    this.model = pickupPlaneAsset;
    this.root.add(this.model);

    this.props = [];
    const propL = this.model.getObjectByName('Prop_L');
    const propR = this.model.getObjectByName('Prop_R');
    if (propL) this.props.push(propL);
    if (propR) this.props.push(propR);

    this.hookAnchor = this.model.getObjectByName('HookAnchor') || null;

    this.cableGeo = new THREE.BufferGeometry();
    this.cablePts = new Float32Array(6);
    this.cableGeo.setAttribute('position', new THREE.BufferAttribute(this.cablePts, 3));
    this.cable = new THREE.Line(this.cableGeo, new THREE.LineBasicMaterial({ color: '#1c1e21', linewidth: 2 }));
    this.cable.visible = false;
    this.cable.frustumCulled = false;
    scene.add(this.cable);

    // Fulton Skyhook vertical retrieval tether + glowing amber helium marker balloon (ZERO pure red!)
    const balloonMat = new THREE.MeshStandardMaterial({
      color: '#f2a82e',
      emissive: '#f0941e',
      emissiveIntensity: 0.85,
      roughness: 0.38,
    });
    this.skyhookBalloon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), balloonMat);
    this.skyhookBalloon.scale.set(1.0, 1.32, 1.0);
    this.skyhookBalloon.visible = false;
    scene.add(this.skyhookBalloon);

    this.propwashPos = new THREE.Vector3(0, -9999, 0);
    this.propwashActive = false;
    this.active = false;
    this.timer = 0;
    this.hooked = false;
    this.liftPhase = 0;
    this.anchorPos = new THREE.Vector3();
    this.approachYaw = 0;
    this._tailWorld = new THREE.Vector3();
  }

  start(pilotPos, yaw, opts = {}) {
    this.active = true;
    this.timer = 0;
    this.hooked = false;
    this.liftPhase = 0;
    this.anchorPos.copy(pilotPos);
    this.approachYaw = opts.approachYaw !== undefined ? opts.approachYaw : yaw;
    this.minClimb = opts.minClimb || 24;
    this.root.visible = true;
    this.cable.visible = true;
    this.skyhookBalloon.visible = true;
    this.propwashActive = true;
  }

  hide() {
    this.active = false;
    this.root.visible = false;
    this.cable.visible = false;
    this.skyhookBalloon.visible = false;
    this.propwashActive = false;
  }

  update(dt, pilotOutPos, harnessWorldPos = null) {
    if (!this.active) return { finished: false, hooked: false, liftPhase: 0 };
    this.timer += dt;
    const t = this.timer;
    const hookTime = 1.65;

    for (const p of this.props) p.rotation.z += dt * 42;

    const fx = -Math.sin(this.approachYaw);
    const fz = -Math.cos(this.approachYaw);

    const along = (t - hookTime) * 44;
    const alt = t < hookTime
      ? 16 + Math.pow(hookTime - t, 1.35) * 14
      : 16 + Math.pow(t - hookTime, 1.48) * (this.minClimb || 24);
    const px = this.anchorPos.x + fx * along;
    const pz = this.anchorPos.z + fz * along;
    const py = this.anchorPos.y + alt;

    this.root.position.set(px, py, pz);
    this.root.rotation.set(t < hookTime ? -0.06 : 0.24, this.approachYaw, Math.sin(t * 2.2) * 0.07);
    this.root.updateMatrixWorld(true);
    this.propwashPos.set(px, this.anchorPos.y, pz);

    if (this.hookAnchor) {
      this.hookAnchor.getWorldPosition(this._tailWorld);
    } else {
      this._tailWorld.set(0, 0.12, 4.45).applyMatrix4(this.root.matrixWorld);
    }

    const baseX = this.anchorPos.x;
    const baseY = this.anchorPos.y + 0.94;
    const baseZ = this.anchorPos.z;

    if (t >= hookTime) {
      this.hooked = true;
      this.skyhookBalloon.visible = false;
      const u = Math.min(1, (t - hookTime) / 2.2);
      // Smooth S-curve elastic extraction off the cushion (zero teleport snap!)
      const s = u * u * (3 - 2 * u);
      this.liftPhase = s;
      const tgtX = this._tailWorld.x - fx * (1.2 - s * 0.4);
      const tgtY = this._tailWorld.y - 6.8;
      const tgtZ = this._tailWorld.z - fz * (1.2 - s * 0.4);
      pilotOutPos.set(
        THREE.MathUtils.lerp(baseX, tgtX, s),
        THREE.MathUtils.lerp(baseY, Math.max(baseY + 0.5, tgtY), s),
        THREE.MathUtils.lerp(baseZ, tgtZ, s)
      );
      const hPos = harnessWorldPos || pilotOutPos;
      this.cablePts[0] = this._tailWorld.x; this.cablePts[1] = this._tailWorld.y; this.cablePts[2] = this._tailWorld.z;
      this.cablePts[3] = hPos.x; this.cablePts[4] = hPos.y; this.cablePts[5] = hPos.z;
    } else {
      this.liftPhase = 0;
      const sway = Math.sin(t * 2.4) * 0.35;
      const balloonY = this.anchorPos.y + 16.2 + Math.sin(t * 3.1) * 0.25;
      this.skyhookBalloon.visible = true;
      this.skyhookBalloon.position.set(baseX + sway, balloonY, baseZ);
      pilotOutPos.set(baseX, baseY, baseZ);
      this.cablePts[0] = baseX + sway; this.cablePts[1] = balloonY - 0.9; this.cablePts[2] = baseZ;
      this.cablePts[3] = baseX; this.cablePts[4] = baseY + 0.45; this.cablePts[5] = baseZ;
    }
    this.cableGeo.attributes.position.needsUpdate = true;

    return {
      finished: t >= 3.85,
      hooked: this.hooked,
      liftPhase: this.liftPhase,
      progress: t / 3.85,
    };
  }
}
