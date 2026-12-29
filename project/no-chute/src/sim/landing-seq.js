// Landing run sequence: pad-clamped 2-5 non-sliding running steps with world-locked heel plants,
// persistent ring-buffer heel marks, and pooled heel-strike dust puff sprites!
import * as THREE from 'three';

const MAX_HEEL_MARKS = 48;
const MAX_DUST_PUFFS = 8;

function _makeDustTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(224,216,198,0.68)');
  g.addColorStop(0.55, 'rgba(205,198,180,0.32)');
  g.addColorStop(1.0, 'rgba(205,198,180,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class LandingSequence {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this.done = false;
    this.timer = 0;
    this.stepsTotal = 4;
    this.stepDuration = 0.34;
    this.yaw = 0;
    this.startPos = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.groundY = 0;
    this.stepLength = 1.15;
    this.zone = null;
    this.cushionType = null;
    this.gearRef = null;
    this.cushionCompression = 0;
    this.subPhase = 'run';
    this.maxDip = 0;
    this.absorbFactor = 0;
    this.readyFactor = 0;

    this.leftFootWorld = new THREE.Vector3();
    this.rightFootWorld = new THREE.Vector3();
    this.lastPlantedIndex = -1;
    this.runPhase = 0;

    // Persistent world-space heel mark decals
    const markGeo = new THREE.PlaneGeometry(0.18, 0.36);
    markGeo.rotateX(-Math.PI / 2);
    const markMat = new THREE.MeshBasicMaterial({
      color: '#1b1610',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.marksMesh = new THREE.InstancedMesh(markGeo, markMat, MAX_HEEL_MARKS);
    this.marksMesh.count = 0;
    this.marksMesh.frustumCulled = false;
    this.scene.add(this.marksMesh);
    this.markCursor = 0;
    this.recentFootprints = [];

    // Pooled heel-strike dust/spray puff sprites
    const dustTex = _makeDustTex();
    this.dustPuffs = [];
    for (let i = 0; i < MAX_DUST_PUFFS; i++) {
      const mat = new THREE.SpriteMaterial({ map: dustTex, transparent: true, opacity: 0, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      this.scene.add(sp);
      this.dustPuffs.push({ sp, mat, age: 99, vx: 0, vy: 0, vz: 0 });
    }
    this.dustCursor = 0;

    this._mat4 = new THREE.Matrix4();
    this._quat = new THREE.Quaternion();
    this._scale = new THREE.Vector3(1, 1, 1);
  }

  clearMarks() {
    this.marksMesh.count = 0;
    this.markCursor = 0;
    this.recentFootprints.length = 0;
    for (const p of this.dustPuffs) {
      p.sp.visible = false;
      p.age = 99;
    }
  }

  _spawnDust(x, y, z, fx, fz) {
    const d = this.dustPuffs[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % MAX_DUST_PUFFS;
    d.sp.visible = true;
    d.sp.position.set(x, y + 0.16, z);
    d.sp.scale.set(0.55, 0.42, 1);
    d.mat.opacity = 0.72;
    d.age = 0;
    d.vx = -fx * 0.8 + (Math.random() - 0.5) * 0.6;
    d.vy = 0.75 + Math.random() * 0.35;
    d.vz = -fz * 0.8 + (Math.random() - 0.5) * 0.6;
  }

  _stampHeelMark(x, y, z, yaw, fx, fz) {
    this._quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this._mat4.compose(new THREE.Vector3(x, y + 0.025, z), this._quat, this._scale);
    this.marksMesh.setMatrixAt(this.markCursor, this._mat4);
    this.markCursor = (this.markCursor + 1) % MAX_HEEL_MARKS;
    this.marksMesh.count = Math.min(MAX_HEEL_MARKS, this.marksMesh.count + 1);
    this.marksMesh.instanceMatrix.needsUpdate = true;

    this.recentFootprints.push({ x, z, radius: 0.45 });
    if (this.recentFootprints.length > 8) this.recentFootprints.shift();
    this._spawnDust(x, y, z, fx, fz);
  }

  _clampToZone(x, z) {
    const zone = this.zone;
    if (!zone) return [x, z];
    const margin = 2.0;
    if (zone.radius) {
      const dx = x - zone.x;
      const dz = z - zone.z;
      const maxR = Math.max(2.0, zone.radius - margin);
      const r = Math.hypot(dx, dz);
      if (r > maxR) {
        return [zone.x + (dx / r) * maxR, zone.z + (dz / r) * maxR];
      }
      return [x, z];
    }
    const maxX = Math.max(1.5, (zone.halfW || 20) - margin);
    const maxZ = Math.max(1.5, (zone.halfD || 20) - margin);
    return [
      THREE.MathUtils.clamp(x, zone.x - maxX, zone.x + maxX),
      THREE.MathUtils.clamp(z, zone.z - maxZ, zone.z + maxZ),
    ];
  }

  start(pos, yaw, groundY, horizontalSpeed = 8.5, opts = {}) {
    this.active = true;
    this.done = false;
    this.timer = 0;
    this.yaw = yaw;
    this.groundY = groundY;
    this.zone = opts.zone || null;
    this.cushionType = opts.cushionType || opts.zone?.cushionType || null;
    this.gearRef = opts.gearRef || opts.zone?.gearRef || null;
    this.cushionCompression = 0;
    this.absorbFactor = 0;
    this.readyFactor = 0;
    this.maxDip = this.cushionType === 'net' ? 2.45 : this.cushionType === 'airbag' ? 1.65 : 0;
    this.subPhase = this.cushionType ? 'absorb' : 'run';
    this.gearRef?.setCompression?.(0);
    const [sx, sz] = this._clampToZone(pos.x, pos.z);
    this.startPos.set(sx, groundY, sz);
    this.pos.copy(this.startPos);

    if (this.cushionType) {
      this.stepsTotal = 2;
      this.stepLength = 0.65;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      for (let i = 0; i < 4; i++) {
        this._spawnDust(sx + (i % 2 === 0 ? -1 : 1) * 1.1, groundY - 0.15, sz + (i < 2 ? -1 : 1) * 1.1, fx, fz);
      }
    } else if (opts.flared) {
      this.stepsTotal = horizontalSpeed > 7.0 ? 3 : 2;
      this.stepLength = THREE.MathUtils.clamp(horizontalSpeed * 0.11, 0.72, 1.05);
    } else {
      this.stepsTotal = horizontalSpeed > 10.5 ? 5 : horizontalSpeed > 7.5 ? 4 : 3;
      this.stepLength = THREE.MathUtils.clamp(horizontalSpeed * 0.14, 0.85, 1.35);
    }
    this.lastPlantedIndex = -1;
    this.leftFootWorld.set(sx - 0.18, groundY, sz);
    this.rightFootWorld.set(sx + 0.18, groundY, sz);
  }

  step(dt) {
    // Always fade active heel-strike dust puffs
    for (const d of this.dustPuffs) {
      if (!d.sp.visible) continue;
      d.age += dt;
      if (d.age > 0.75) {
        d.sp.visible = false;
      } else {
        d.sp.position.x += d.vx * dt;
        d.sp.position.y += d.vy * dt;
        d.sp.position.z += d.vz * dt;
        const sc = 0.55 + d.age * 1.9;
        d.sp.scale.set(sc, sc * 0.75, 1);
        d.mat.opacity = 0.65 * (1 - d.age / 0.75);
      }
    }

    if (!this.active || this.done) return { finished: this.done };
    this.timer += dt;

    // Soft cushioned / deceleration-net 3-beat landing (absorb -> recover -> ready)
    if (this.cushionType) {
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw);
      const rz = -Math.sin(this.yaw);
      const t = this.timer;

      if (t < 0.52) {
        // Beat 1: Soft athletic absorption sinking into airbag / net cradle!
        this.subPhase = 'absorb';
        const u = t / 0.52;
        const e = Math.sin(u * Math.PI * 0.5);
        this.cushionCompression = e;
        this.absorbFactor = Math.sin(u * Math.PI * 0.55);
        this.readyFactor = 0;
        this.runPhase = 0;
      } else if (t < 1.25) {
        // Beat 2: Elastic rebound + 2 short stabilized steps toward cushion center!
        this.subPhase = 'recover';
        const u = (t - 0.52) / 0.73;
        this.cushionCompression = THREE.MathUtils.lerp(1.0, 0.18, 1 - Math.pow(1 - u, 2.2));
        this.absorbFactor = Math.max(0, 1 - u * 1.45);
        this.readyFactor = Math.min(1, Math.max(0, (u - 0.55) / 0.45));
        this.runPhase = u;
      } else {
        // Beat 3: Standing braced upright on cushion looking up for Skyhook pickup!
        this.subPhase = 'ready';
        const u = Math.min(1, (t - 1.25) / 0.50);
        this.cushionCompression = THREE.MathUtils.lerp(0.18, 0.12, u);
        this.absorbFactor = 0;
        this.readyFactor = 1.0;
        this.runPhase = 0;
      }

      this.gearRef?.setCompression?.(this.cushionCompression);
      const surfaceY = this.groundY - this.cushionCompression * this.maxDip;
      const forwardShift = THREE.MathUtils.clamp(t / 1.25, 0, 1) * 0.85;
      const [cx, cz] = this._clampToZone(this.startPos.x + fx * forwardShift, this.startPos.z + fz * forwardShift);
      const hipH = THREE.MathUtils.lerp(0.94, 0.62, this.absorbFactor);
      this.pos.set(cx, surfaceY + hipH, cz);
      this.leftFootWorld.set(cx - rx * 0.19, surfaceY, cz - rz * 0.19);
      this.rightFootWorld.set(cx + rx * 0.19, surfaceY, cz + rz * 0.19);

      if (t >= 1.75) {
        this.done = true;
        this.active = false;
        return { finished: true };
      }
      return { finished: false };
    }

    const totalDur = this.stepsTotal * this.stepDuration + 0.35;
    const progress = Math.min(1, this.timer / totalDur);
    const easeDist = 1 - Math.pow(1 - progress, 2.1);
    const totalDist = this.stepsTotal * this.stepLength;

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    const stepFloat = Math.min(this.stepsTotal, this.timer / this.stepDuration);
    const stepIdx = Math.floor(stepFloat);
    this.runPhase = stepFloat * 0.5;

    if (stepIdx > this.lastPlantedIndex && stepIdx <= this.stepsTotal) {
      this.lastPlantedIndex = stepIdx;
      const side = stepIdx % 2 === 0 ? -0.18 : 0.18;
      const d = (stepIdx / this.stepsTotal) * totalDist * 0.96;
      const [px, pz] = this._clampToZone(
        this.startPos.x + fx * d + rx * side,
        this.startPos.z + fz * d + rz * side
      );
      if (stepIdx % 2 === 0) this.leftFootWorld.set(px, this.groundY, pz);
      else this.rightFootWorld.set(px, this.groundY, pz);
      this._stampHeelMark(px, this.groundY, pz, this.yaw, fx, fz);
    }

    const bob = progress < 0.92 ? Math.abs(Math.sin(stepFloat * Math.PI)) * 0.08 : 0;
    const [cx, cz] = this._clampToZone(
      this.startPos.x + fx * totalDist * easeDist,
      this.startPos.z + fz * totalDist * easeDist
    );
    this.pos.set(cx, this.groundY + 0.94 + bob, cz);

    if (this.timer >= totalDur) {
      this.done = true;
      this.active = false;
      return { finished: true };
    }
    return { finished: false };
  }
}
