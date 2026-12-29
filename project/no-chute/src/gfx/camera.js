// Pilot-anchored heading-frame chase camera:
// - ZERO world-space velocity lag at any airspeed (34–78 m/s) or dive angle
// - Bounded angular yaw follow so continuous 360° carving never loses the pilot
// - Clamped pack glance so nearby off-axis pack can never yank the pilot off-screen
// - Smooth FOV swing (55° -> 80°) & 1/3 bank lean (respects Reduced Motion)
import * as THREE from 'three';

function shortestAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 922, 6);
    this.lookAt = new THREE.Vector3(0, 920, -10);
    this.camYaw = 0;
    // Heading-local offsets relative to pilotPos:
    // localCam = (right, up, back)  |  localLook = (right, up, forward)
    this.localCam = new THREE.Vector3(0, 1.7, 4.8);
    this.localLook = new THREE.Vector3(0, -0.5, 9.0);
    this._snapped = false;

    this.currentFov = 58;
    this.currentRoll = 0;
    this.shake = 0;
    this.time = 0;

    this._desiredLocalCam = new THREE.Vector3();
    this._desiredLocalLook = new THREE.Vector3();
    this._packDelta = new THREE.Vector3();
    this._blendLook = new THREE.Vector3();
    this._rollQuat = new THREE.Quaternion();
    this._fwd = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
  }

  snap(pos, lookAt, fov = 58) {
    this.pos.copy(pos);
    this.lookAt.copy(lookAt);
    this.currentFov = fov;
    this.currentRoll = 0;
    this.camera.position.copy(pos);
    this.camera.lookAt(lookAt);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this._snapped = true;
  }

  addShake(amount) {
    this.shake = Math.min(0.65, this.shake + amount);
  }

  update(dt, state) {
    this.time += dt;
    const {
      mode = 'wingsuit',
      pilotPos,
      pilotYaw = 0,
      pilotBank = 0,
      pilotPitch = -0.44,
      speed = 32,
      packPos = null,
      proximity = 0,
      reducedMotion = false,
      catchPhase = null,
      planePos = null,
    } = state;

    const diveFactor = mode === 'wingsuit'
      ? THREE.MathUtils.clamp((-pilotPitch - 0.55) / 0.90, 0, 1)
      : 0;

    // Seed heading-local offsets seamlessly on the first update after snap()
    if (this._snapped) {
      this.camYaw = pilotYaw;
      const fx0 = -Math.sin(pilotYaw);
      const fz0 = -Math.cos(pilotYaw);
      const rx0 = Math.cos(pilotYaw);
      const rz0 = -Math.sin(pilotYaw);

      const dcx = this.pos.x - pilotPos.x;
      const dcy = this.pos.y - pilotPos.y;
      const dcz = this.pos.z - pilotPos.z;
      this.localCam.set(
        dcx * rx0 + dcz * rz0,
        dcy,
        -(dcx * fx0 + dcz * fz0)
      );

      const dlx = this.lookAt.x - pilotPos.x;
      const dly = this.lookAt.y - pilotPos.y;
      const dlz = this.lookAt.z - pilotPos.z;
      this.localLook.set(
        dlx * rx0 + dlz * rz0,
        dly,
        dlx * fx0 + dlz * fz0
      );
      this._snapped = false;
    }

    // Bounded angular yaw follow so carving feels fluid without EVER losing the pilot
    if (mode === 'wingsuit' || mode === 'canopy') {
      const yawRate = mode === 'wingsuit' ? 12.0 : 9.5;
      const maxLag = mode === 'wingsuit'
        ? THREE.MathUtils.lerp(0.14, 0.06, diveFactor)
        : 0.16;
      const yawDiff = shortestAngle(this.camYaw, pilotYaw);
      this.camYaw += yawDiff * (1 - Math.exp(-yawRate * dt));
      const rem = shortestAngle(this.camYaw, pilotYaw);
      if (Math.abs(rem) > maxLag) {
        this.camYaw = pilotYaw - THREE.MathUtils.clamp(rem, -maxLag, maxLag);
      }
    } else {
      const yawDiff = shortestAngle(this.camYaw, pilotYaw);
      this.camYaw += yawDiff * (1 - Math.exp(-16.0 * dt));
    }

    const fx = -Math.sin(this.camYaw);
    const fz = -Math.cos(this.camYaw);
    const rx = Math.cos(this.camYaw);
    const rz = -Math.sin(this.camYaw);

    let targetFov = 55;
    let targetRoll = 0;
    let offsetRate = 10.0;

    if (mode === 'title') {
      const sway = reducedMotion ? 0 : Math.sin(this.time * 0.42) * 0.55;
      this._desiredLocalCam.set(0.75 + sway, 1.95 + Math.cos(this.time * 0.35) * 0.14, 4.5);
      this._desiredLocalLook.set(0, -4.8, 14.0);
      targetFov = 62;
      targetRoll = reducedMotion ? 0 : -pilotBank * 0.14;
      offsetRate = 4.5;
    } else if (mode === 'door') {
      this._desiredLocalCam.set(0.25, 1.75, 3.85);
      if (packPos) {
        this._blendLook.lerpVectors(pilotPos, packPos, 0.52);
        this._blendLook.y += 0.35;
        const dlx = this._blendLook.x - pilotPos.x;
        const dly = this._blendLook.y - pilotPos.y;
        const dlz = this._blendLook.z - pilotPos.z;
        this._desiredLocalLook.set(dlx * rx + dlz * rz, dly, dlx * fx + dlz * fz);
      } else {
        this._desiredLocalLook.set(0, 0.6, 8.0);
      }
      targetFov = 64;
      offsetRate = 7.0;
    } else if (mode === 'catch') {
      this._desiredLocalCam.set(1.45, 1.05, 2.15);
      this._desiredLocalLook.set(0.35, 0.12, 0.35);
      targetFov = catchPhase === 'swing' ? 60 : 54;
      targetRoll = reducedMotion ? 0 : pilotBank * 0.18;
      offsetRate = 9.0;
    } else if (mode === 'canopy') {
      this._desiredLocalCam.set(0, 2.25, 7.6);
      this._desiredLocalLook.set(0, 1.55, 6.0);
      targetFov = 64;
      targetRoll = reducedMotion ? 0 : pilotBank * 0.14;
      offsetRate = 8.5;
    } else if (mode === 'landing') {
      this._desiredLocalCam.set(0.7, 1.65, 5.2);
      this._desiredLocalLook.set(0, 0.95, 7.5);
      targetFov = 60;
      offsetRate = 6.0;
    } else if (mode === 'pickup') {
      this._desiredLocalCam.set(3.8, 1.9, 8.4);
      if (planePos) {
        this._blendLook.lerpVectors(pilotPos, planePos, 0.38);
        const dlx = this._blendLook.x - pilotPos.x;
        const dly = this._blendLook.y - pilotPos.y;
        const dlz = this._blendLook.z - pilotPos.z;
        this._desiredLocalLook.set(dlx * rx + dlz * rz, dly, dlx * fx + dlz * fz);
      } else {
        this._desiredLocalLook.set(0, 3.0, 0);
      }
      targetFov = 64;
      offsetRate = 4.8;
    } else {
      // Active wingsuit flight: strictly pilot-anchored (0.00 m velocity lag!)
      const spdNorm = THREE.MathUtils.clamp((speed - 20) / 57.78, 0, 1);
      const back = THREE.MathUtils.lerp(THREE.MathUtils.lerp(4.6, 5.8, spdNorm), 4.0, diveFactor);
      const up = THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.55, 1.80, spdNorm), 4.8, diveFactor);
      const side = (reducedMotion ? 0 : pilotBank * 0.42) * (1 - diveFactor * 0.65);

      const lookFwd = THREE.MathUtils.lerp(9.0, 2.2, diveFactor);
      const lookUp = THREE.MathUtils.lerp(-0.55, -4.4, diveFactor);
      const lookSide = (reducedMotion ? 0 : pilotBank * 0.55) * (1 - diveFactor * 0.6);

      this._desiredLocalCam.set(side, up, back);
      this._desiredLocalLook.set(lookSide, lookUp, lookFwd);

      // Strictly bounded pack glance: never pulls the pilot toward the screen edge!
      if (packPos) {
        this._packDelta.subVectors(packPos, pilotPos);
        const dist = this._packDelta.length();
        const fwdDot = this._packDelta.x * fx + this._packDelta.z * fz;
        if (dist < 95 && fwdDot > 2.0) {
          const w = 1 - diveFactor * 0.8;
          const packSide = this._packDelta.x * rx + this._packDelta.z * rz;
          const glanceSide = THREE.MathUtils.clamp(packSide * 0.14, -0.75, 0.75) * w;
          const glanceUp = THREE.MathUtils.clamp(this._packDelta.y * 0.14, -0.65, 0.65) * w;
          this._desiredLocalLook.x += glanceSide;
          this._desiredLocalLook.y += glanceUp;
        }
      }

      targetFov = reducedMotion
        ? THREE.MathUtils.lerp(56, 62, spdNorm)
        : THREE.MathUtils.lerp(55, 80, spdNorm);
      targetRoll = reducedMotion ? 0 : pilotBank * (1 / 3);
      offsetRate = 10.0;
    }

    const offsetLerp = 1 - Math.exp(-offsetRate * dt);
    this.localCam.lerp(this._desiredLocalCam, offsetLerp);
    this.localLook.lerp(this._desiredLocalLook, offsetLerp);

    // Reconstruct exact pilot-anchored world camera & lookAt every frame
    this.pos.set(
      pilotPos.x + rx * this.localCam.x - fx * this.localCam.z,
      pilotPos.y + this.localCam.y,
      pilotPos.z + rz * this.localCam.x - fz * this.localCam.z
    );
    this.lookAt.set(
      pilotPos.x + rx * this.localLook.x + fx * this.localLook.z,
      pilotPos.y + this.localLook.y,
      pilotPos.z + rz * this.localLook.x + fz * this.localLook.z
    );

    this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6.0);
    this.currentRoll += (targetRoll - this.currentRoll) * Math.min(1, dt * 7.0);

    // Subtle speed/proximity buffeting perpendicular to view (disabled in Reduced Motion)
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const buff = reducedMotion ? 0 : this.shake * 0.22 + proximity * (speed / 78) * 0.045;
    const sx = buff ? Math.sin(this.time * 47.3) * buff : 0;
    const sy = buff ? Math.cos(this.time * 53.7) * buff : 0;

    this._fwd.subVectors(this.lookAt, this.pos).normalize();
    this._camRight.crossVectors(this._fwd, THREE.Object3D.DEFAULT_UP);
    if (this._camRight.lengthSq() < 1e-4) this._camRight.set(rx, 0, rz);
    else this._camRight.normalize();
    this._camUp.crossVectors(this._camRight, this._fwd).normalize();

    this.camera.position.set(
      this.pos.x + this._camRight.x * sx + this._camUp.x * sy,
      this.pos.y + this._camRight.y * sx + this._camUp.y * sy,
      this.pos.z + this._camRight.z * sx + this._camUp.z * sy
    );
    this.camera.lookAt(this.lookAt);

    if (Math.abs(this.currentRoll) > 0.001) {
      this._fwd.subVectors(this.lookAt, this.camera.position).normalize();
      this._rollQuat.setFromAxisAngle(this._fwd, this.currentRoll);
      this.camera.quaternion.premultiply(this._rollQuat);
    }

    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
