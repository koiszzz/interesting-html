// Dramatic slow-motion catch sequence:
// 0.00-0.22s: 0.30x slow-mo, glove touches strap, fingers open, cloth slips 7cm
// 0.22-0.50s: 0.30x slow-mo, shoulder lunges forward, second grip holds tight
// 0.50-1.15s: smooth return to 1.0x, pack swings onto back, two straps click, music stops!
import * as THREE from 'three';

export class CatchSequence {
  constructor() {
    this.active = false;
    this.done = false;
    this.timer = 0;
    this.duration = 1.15;
    this.phase = 'idle'; // 'slip' | 'grip' | 'swing' | 'done'
    this.timeScale = 1.0;
    this.handCurl = 0.2;
    this.reachWeight = 0;
    this.packTargetWorld = new THREE.Vector3();
    this.startOffset = new THREE.Vector3();
    this.click1Fired = false;
    this.click2Fired = false;
    this.musicStopped = false;
    this._v = new THREE.Vector3();
    this._grabOff = new THREE.Vector3();
  }

  reset() {
    this.active = false;
    this.done = false;
    this.timer = 0;
    this.phase = 'idle';
    this.timeScale = 1.0;
    this.handCurl = 0.2;
    this.reachWeight = 0;
    this.click1Fired = false;
    this.click2Fired = false;
    this.musicStopped = false;
  }

  start(pilotPos, packPos) {
    this.active = true;
    this.done = false;
    this.timer = 0;
    this.phase = 'slip';
    this.startOffset.subVectors(packPos, pilotPos);
    this.click1Fired = false;
    this.click2Fired = false;
    this.musicStopped = false;
  }

  // Advances using real (unscaled) delta time so slow-mo lasts the exact intended real seconds
  step(realDt, pilotRig, packView, audio) {
    if (!this.active || this.done) {
      this.timeScale = 1.0;
      return { finished: false, reachTargetWorld: null, reachWeight: 0, handCurl: 0.2 };
    }

    this.timer += realDt;
    const t = this.timer;

    // Anchor at right shoulder + comfortable anatomical reach direction
    pilotRig.torsoGroup.updateMatrixWorld(true);
    const backMountWorld = pilotRig.backPackMount.getWorldPosition(this._v);

    if (t < 0.24) {
      // Phase 1: first grip slips slightly (stays <= 2 cm contact)
      this.phase = 'slip';
      this.timeScale = 0.3;
      const u = t / 0.24;
      const slip = Math.sin(u * Math.PI) * 0.015;
      this.handCurl = THREE.MathUtils.lerp(0.85, 0.14, u);
      this.reachWeight = 1.0;

      // rightArm is on world +rightDir (screen right!) with bodyPivot.rotation.y = 0
      const shW = pilotRig.rightArm.shoulder.getWorldPosition(new THREE.Vector3());
      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(pilotRig.root.quaternion);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(pilotRig.root.quaternion);
      const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(pilotRig.root.quaternion);
      const anchor = shW
        .addScaledVector(forwardDir, 0.36 + slip)
        .addScaledVector(rightDir, 0.24)
        .addScaledVector(upDir, 0.10);

      const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, -0.2));
      packView.root.quaternion.copy(pilotRig.root.quaternion).multiply(tiltQ);
      const grabOffsetWorld = packView.getGrabAnchorLocal(this._grabOff).clone().applyQuaternion(packView.root.quaternion);
      packView.root.position.copy(anchor).sub(grabOffsetWorld);
      packView.root.updateMatrixWorld(true);
      return { finished: false, reachTargetWorld: packView.getGrabAnchorWorld(), reachWeight: 1, handCurl: this.handCurl };
    }

    if (t < 0.56) {
      // Phase 2: second grip holds firmly
      this.phase = 'grip';
      this.timeScale = 0.3;
      const u = (t - 0.24) / 0.32;
      this.handCurl = THREE.MathUtils.lerp(0.15, 1.0, Math.min(1, u * 2.4));
      this.reachWeight = 1.0;

      const shW = pilotRig.rightArm.shoulder.getWorldPosition(new THREE.Vector3());
      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(pilotRig.root.quaternion);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(pilotRig.root.quaternion);
      const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(pilotRig.root.quaternion);
      const anchor = shW
        .addScaledVector(forwardDir, 0.36)
        .addScaledVector(rightDir, 0.24)
        .addScaledVector(upDir, 0.10);

      const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, -0.2));
      packView.root.quaternion.copy(pilotRig.root.quaternion).multiply(tiltQ);
      const grabOffsetWorld = packView.getGrabAnchorLocal(this._grabOff).clone().applyQuaternion(packView.root.quaternion);
      packView.root.position.copy(anchor).sub(grabOffsetWorld);
      packView.root.updateMatrixWorld(true);
      return { finished: false, reachTargetWorld: packView.getGrabAnchorWorld(), reachWeight: 1, handCurl: this.handCurl };
    }

    if (t < this.duration) {
      // Phase 3: swing onto back, two straps click, music stops
      this.phase = 'swing';
      const u = (t - 0.56) / (this.duration - 0.56);
      this.timeScale = THREE.MathUtils.lerp(0.35, 1.0, u);
      const ease = u * u * (3 - 2 * u);

      const shW = pilotRig.rightArm.shoulder.getWorldPosition(new THREE.Vector3());
      const forwardDir = new THREE.Vector3(0, 0, -1).applyQuaternion(pilotRig.root.quaternion);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(pilotRig.root.quaternion);
      const upDir = new THREE.Vector3(0, 1, 0).applyQuaternion(pilotRig.root.quaternion);
      const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, -0.2));
      const startQ = pilotRig.root.quaternion.clone().multiply(tiltQ);
      const grabOffsetWorld = packView.getGrabAnchorLocal(this._grabOff).clone().applyQuaternion(startQ);
      const startP = shW
        .addScaledVector(forwardDir, 0.36)
        .addScaledVector(rightDir, 0.24)
        .addScaledVector(upDir, 0.10)
        .sub(grabOffsetWorld);

      packView.root.position.lerpVectors(startP, backMountWorld, ease);
      packView.root.quaternion.slerpQuaternions(startQ, pilotRig.root.quaternion, ease);
      packView.root.updateMatrixWorld(true);
      this.reachWeight = Math.max(0, 1 - u * 1.2);
      this.handCurl = 0.95;

      if (u > 0.48 && !this.click1Fired) {
        this.click1Fired = true;
        audio?.playBuckleClick(0);
      }
      if (u > 0.82 && !this.click2Fired) {
        this.click2Fired = true;
        audio?.playBuckleClick(1);
        if (!this.musicStopped) {
          this.musicStopped = true;
          audio?.stopMusicInstant();
          pilotRig.triggerNod();
        }
      }

      return { finished: false, reachTargetWorld: packView.getGrabAnchorWorld(), reachWeight: this.reachWeight, handCurl: this.handCurl };
    }

    // Complete! Lock pack onto pilot backplate
    this.done = true;
    this.active = false;
    this.phase = 'done';
    this.timeScale = 1.0;
    packView.attachToParent(pilotRig.backPackMount);
    if (!this.musicStopped) {
      this.musicStopped = true;
      audio?.stopMusicInstant();
      pilotRig.triggerNod();
    }
    return { finished: true, reachTargetWorld: null, reachWeight: 0, handCurl: 0.25 };
  }
}
