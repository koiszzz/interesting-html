// Articulated 3D Pilot Rig driven by Blender-built pilot.glb (45 bones + morph-target wings):
// - Rest-quaternion-safe animation across all Blender-exported bones (zero gimbal/axis flips)
// - Analytical world-space 2-bone IK for hand-to-strap catch (<= 2 cm contact) & canopy toggles
// - Morph-target wing membranes: Wings_Inflated, Wings_Draped, Wings_FlutterA/B (non-looping!)
// - Empty dorsal harness cradle with loose swinging Buckle_L / Buckle_R bones
// - Preserves full PBR textures while supporting unlockable Gear tint presets
import * as THREE from 'three';

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _shW = new THREE.Vector3();
const _elW = new THREE.Vector3();
const _hdW = new THREE.Vector3();
const _handTargetW = new THREE.Vector3();
const _poleW = new THREE.Vector3();
const _curDirW = new THREE.Vector3();
const _desDirW = new THREE.Vector3();
const _curDirL = new THREE.Vector3();
const _desDirL = new THREE.Vector3();
const _parentQuatW = new THREE.Quaternion();
const _invParentQuatW = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lTargetW = new THREE.Vector3();
const _rTargetW = new THREE.Vector3();

function solveTwoBoneIK(shoulderWorld, targetWorld, upperLen, lowerLen, poleDirWorld, outElbowWorld) {
  _vA.subVectors(targetWorld, shoulderWorld);
  let dist = _vA.length();
  const minDist = Math.abs(upperLen - lowerLen) + 0.004;
  const maxDist = upperLen + lowerLen - 0.003;
  if (dist < 1e-4) dist = minDist;
  const clampedDist = Math.min(maxDist, Math.max(minDist, dist));
  _vA.multiplyScalar(1 / dist);

  const cosAngle = THREE.MathUtils.clamp(
    (upperLen * upperLen + clampedDist * clampedDist - lowerLen * lowerLen) / (2 * upperLen * clampedDist),
    -1,
    1
  );
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  const dotP = poleDirWorld.dot(_vA);
  _vB.copy(poleDirWorld).addScaledVector(_vA, -dotP);
  if (_vB.lengthSq() < 1e-5) {
    _vB.set(0, 1, 0).addScaledVector(_vA, -_vA.y);
    if (_vB.lengthSq() < 1e-5) _vB.set(0, 0, 1);
  }
  _vB.normalize();

  outElbowWorld
    .copy(shoulderWorld)
    .addScaledVector(_vA, upperLen * cosAngle)
    .addScaledVector(_vB, upperLen * sinAngle);
}

class Spring1D {
  constructor(stiffness = 120, damping = 16) {
    this.k = stiffness;
    this.d = damping;
    this.x = 0;
    this.v = 0;
  }
  step(target, dt) {
    const f = (target - this.x) * this.k - this.v * this.d;
    this.v += f * dt;
    this.x += this.v * dt;
    return this.x;
  }
  reset(val = 0) {
    this.x = val;
    this.v = 0;
  }
}

export class PilotRig {
  constructor(gear, pilotAsset) {
    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    this.gear = gear;
    this.time = 0;
    this.lastHandErrorCm = 0;
    this.nodTimer = 0;
    this.drapeWeight = 0;

    this.springs = {
      headYaw: new Spring1D(110, 14),
      headPitch: new Spring1D(95, 13),
      spineTwist: new Spring1D(90, 14),
      spineArch: new Spring1D(80, 12),
      leftArmSweep: new Spring1D(85, 13),
      rightArmSweep: new Spring1D(85, 13),
      shoulderBraceL: new Spring1D(140, 16),
      shoulderBraceR: new Spring1D(140, 16),
      buckleL: new Spring1D(65, 6),
      buckleR: new Spring1D(58, 5.5),
      nod: new Spring1D(120, 11),
    };

    // Mount Blender pilot.glb inside bodyPivot
    this.model = pilotAsset;
    this.bodyPivot.add(this.model);

    // Index all bones, rest quaternions, materials & morph targets
    this.bones = {};
    this.restQuats = {};
    this.materials = {};
    this.wingMesh = null;
    this.wingMorphIdx = {};

    this.model.traverse((obj) => {
      if (obj.isBone) {
        this.bones[obj.name] = obj;
        this.restQuats[obj.name] = obj.quaternion.clone();
      }
      if (obj.isMesh) {
        if ((obj.name.startsWith('Wingsuit_Wings') || obj.parent?.name === 'Wingsuit_Wings') && obj.morphTargetDictionary) {
          this.wingMesh = obj;
          this.wingMorphIdx = obj.morphTargetDictionary;
          obj.frustumCulled = false;
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && m.name && !this.materials[m.name]) {
            this.materials[m.name] = m;
          }
        }
      }
    });

    // Measure exact rest bone lengths in world space
    this.root.updateMatrixWorld(true);
    this.upperArmLen = this._boneDist('UpperArm_R', 'LowerArm_R') || 0.292;
    this.lowerArmLen = this._boneDist('LowerArm_R', 'Hand_R') || 0.266;
    this.upperLegLen = this._boneDist('UpperLeg_R', 'LowerLeg_R') || 0.407;
    this.lowerLegLen = this._boneDist('LowerLeg_R', 'Foot_R') || 0.371;

    // Attach clean pack mount directly to Spine1 (DO NOT use exported BackPackMount — inverted Z!)
    this.backPackMount = new THREE.Group();
    this.backPackMount.name = 'RuntimeBackPackMount';
    this.backPackMount.position.set(0, 0.003, 0.245);
    this.backPackMount.rotation.set(0, 0, 0);
    if (this.bones.Spine1) {
      this.bones.Spine1.add(this.backPackMount);
    } else {
      this.bodyPivot.add(this.backPackMount);
    }

    // Compatibility references used by CatchSequence
    this.torsoGroup = this.bones.Spine1 || this.bodyPivot;
    this.rightArm = { shoulder: this.bones.UpperArm_R || this.bodyPivot };

    // Record finger bone lists
    this.fingerNames = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

    this.applyGear(gear);
  }

  _boneDist(nameA, nameB) {
    const a = this.bones[nameA];
    const b = this.bones[nameB];
    if (!a || !b) return 0;
    a.getWorldPosition(_vA);
    b.getWorldPosition(_vB);
    return _vA.distanceTo(_vB);
  }

  _resetBone(name) {
    const b = this.bones[name];
    const rq = this.restQuats[name];
    if (b && rq) b.quaternion.copy(rq);
  }

  // Apply small parent-space Euler rotation delta on top of the bone's glTF rest quaternion
  _applyBoneDelta(name, rx, ry, rz) {
    const b = this.bones[name];
    const rq = this.restQuats[name];
    if (!b || !rq) return;
    _euler.set(rx, ry, rz, 'YXZ');
    _deltaQ.setFromEuler(_euler);
    b.quaternion.copy(rq).premultiply(_deltaQ);
  }

  // Aim a bone's segment (bone -> childBone) toward targetWorld without twisting rest axis
  _aimBoneToward(boneName, childName, targetWorld) {
    const b = this.bones[boneName];
    const c = this.bones[childName];
    if (!b || !c || !b.parent) return;

    b.parent.updateMatrixWorld(true);
    b.getWorldPosition(_shW);
    c.getWorldPosition(_hdW);
    _curDirW.subVectors(_hdW, _shW);
    _desDirW.subVectors(targetWorld, _shW);
    if (_curDirW.lengthSq() < 1e-6 || _desDirW.lengthSq() < 1e-6) return;
    _curDirW.normalize();
    _desDirW.normalize();

    b.parent.getWorldQuaternion(_parentQuatW);
    _invParentQuatW.copy(_parentQuatW).invert();
    _curDirL.copy(_curDirW).applyQuaternion(_invParentQuatW).normalize();
    _desDirL.copy(_desDirW).applyQuaternion(_invParentQuatW).normalize();

    _deltaQ.setFromUnitVectors(_curDirL, _desDirL);
    b.quaternion.premultiply(_deltaQ);
    b.updateMatrixWorld(true);
  }

  _solveBoneChainIK(upperName, lowerName, endName, targetWorld, poleDirWorld) {
    const uBone = this.bones[upperName];
    const lBone = this.bones[lowerName];
    const eBone = this.bones[endName];
    if (!uBone || !lBone || !eBone) return;

    // Reset to rest pose first so direction delta is strictly deterministic
    this._resetBone(upperName);
    this._resetBone(lowerName);
    this.root.updateMatrixWorld(true);

    const upperLen = this._boneDist(upperName, lowerName);
    const lowerLen = this._boneDist(lowerName, endName);
    uBone.getWorldPosition(_shW);

    solveTwoBoneIK(_shW, targetWorld, upperLen, lowerLen, poleDirWorld, _elW);
    this._aimBoneToward(upperName, lowerName, _elW);
    this._aimBoneToward(lowerName, endName, targetWorld);
  }

  _curlFingers(side, curl) {
    const c = THREE.MathUtils.clamp(curl, 0, 1);
    const sign = side === 'R' ? -1 : 1;
    for (const f of this.fingerNames) {
      const b1 = `${f}1_${side}`;
      const b2 = `${f}2_${side}`;
      if (f === 'Thumb') {
        this._applyBoneDelta(b1, c * 0.45, 0, sign * c * 0.35);
        this._applyBoneDelta(b2, c * 0.55, 0, 0);
      } else {
        this._applyBoneDelta(b1, 0, 0, sign * c * 0.92);
        this._applyBoneDelta(b2, 0, 0, sign * c * 1.05);
      }
    }
  }

  _setWingMorph(name, value) {
    if (!this.wingMesh || !this.wingMesh.morphTargetInfluences) return;
    const idx = this.wingMorphIdx[name];
    if (idx !== undefined) {
      this.wingMesh.morphTargetInfluences[idx] = THREE.MathUtils.clamp(value, 0, 1);
    }
  }

  applyGear(gear) {
    this.gear = gear;
    const isDefault = gear.id === 'navy';
    // Base PBR textures already carry Fjord Navy colors; alternate suits tint subtly without losing normal/roughness detail
    const tint = (matName, hex) => {
      const m = this.materials[matName];
      if (!m) return;
      if (isDefault) m.color.set('#ffffff');
      else m.color.set(hex);
    };

    if (isDefault) {
      ['PilotSuitBlue', 'PilotSuitSolid', 'PilotWingPanel', 'PilotPanelWhite', 'PilotTrimGold', 'PilotHelmet'].forEach((n) => tint(n, '#ffffff'));
    } else {
      const suitCol = new THREE.Color(gear.suit).multiplyScalar(2.4);
      const hexSuit = `#${suitCol.getHexString()}`;
      tint('PilotSuitBlue', hexSuit);
      tint('PilotSuitSolid', hexSuit);
      tint('PilotWingPanel', hexSuit);
      tint('PilotHelmet', hexSuit);
      tint('PilotTrimGold', gear.trim);
      tint('PilotPanelWhite', gear.panel);
    }
    if (this.materials.PilotVisor) {
      this.materials.PilotVisor.color.set(gear.visor);
    }
  }

  setEnvMap(visorCubeMap) {
    if (this.materials.PilotVisor) {
      this.materials.PilotVisor.envMap = visorCubeMap;
      this.materials.PilotVisor.envMapIntensity = 2.2;
      this.materials.PilotVisor.needsUpdate = true;
    }
    if (this.materials.PilotHelmet) {
      this.materials.PilotHelmet.envMap = visorCubeMap;
      this.materials.PilotHelmet.envMapIntensity = 1.0;
      this.materials.PilotHelmet.needsUpdate = true;
    }
  }

  triggerNod() {
    this.nodTimer = 0.55;
  }

  snapPose(isUpright) {
    this.bodyPivot.rotation.set(isUpright ? 0 : -Math.PI * 0.5, 0, 0);
    this.drapeWeight = isUpright ? 1 : 0;
    this.root.updateMatrixWorld(true);
  }

  update(dt, state) {
    this.time += dt;
    const {
      pos,
      quat,
      speed = 32,
      bank = 0,
      pitch = -0.35,
      headYaw = 0,
      headPitch = 0,
      flinchSide = 0,
      hasPack = false,
      mode = 'wingsuit',
      reachTargetWorld = null,
      reachWeight = 0,
      handCurl = 0.15,
      leftFootWorld = null,
      rightFootWorld = null,
      runPhase = 0,
      canopyTogglesWorld = null,
      flare = 0,
      agl = 100,
      doorLeapPhase = 0,
      landingAbsorb = 0,
      landingReady = 0,
      pickupLiftPhase = 0,
    } = state;

    this.root.position.copy(pos);
    this.root.quaternion.copy(quat);

    // Upright (door/canopy/landing/pickup): bodyPivot.rotation.x = 0 (head +Y, forward -Z, back +Z)
    // Wingsuit flight: bodyPivot.rotation.x = -PI/2 (head -Z forward, back +Y skyward!)
    const isUpright = mode === 'door' || mode === 'canopy' || mode === 'landing' || mode === 'pickup';
    const leapPitch = mode === 'door' && doorLeapPhase > 0.35
      ? THREE.MathUtils.clamp((doorLeapPhase - 0.35) / 0.65, 0, 1) * (-Math.PI * 0.5)
      : 0;
    const targetPivotX = mode === 'door' ? leapPitch : isUpright ? 0 : -Math.PI * 0.5;
    this.bodyPivot.rotation.x += (targetPivotX - this.bodyPivot.rotation.x) * Math.min(1, dt * (isUpright ? 12 : 10));
    this.bodyPivot.rotation.y = 0;

    // Subtle nod after catching the pack
    let nodOffset = 0;
    if (this.nodTimer > 0) {
      this.nodTimer = Math.max(0, this.nodTimer - dt);
      nodOffset = Math.sin(this.nodTimer * Math.PI * 3.6) * 0.22;
    }

    // Subtle breathing chest expansion + pelvic/clavicle anticipation
    const breath = Math.sin(this.time * (mode === 'wingsuit' ? 3.2 : 2.1)) * 0.025;
    const isRun = mode === 'landing';
    const runTwist = isRun ? Math.sin(runPhase * Math.PI * 2) * 0.16 : 0;
    const runBounce = isRun ? Math.abs(Math.sin(runPhase * Math.PI * 2)) * 0.05 : 0;
    const vib = mode === 'door' ? Math.sin(this.time * 28.0) * 0.012 : 0;

    const twistTarget = bank * 0.22 + flinchSide * -0.16 - runTwist;
    const archTarget = isUpright
      ? (mode === 'door'
          ? THREE.MathUtils.lerp(0.18 + vib, -0.12, Math.min(1, doorLeapPhase * 1.4))
          : mode === 'pickup'
            ? THREE.MathUtils.lerp(0.06, -0.22, pickupLiftPhase)
            : isRun
              ? THREE.MathUtils.lerp(0.20, 0.44, landingAbsorb) * (1 - landingReady * 0.85)
              : 0.04)
      : THREE.MathUtils.clamp(-pitch * 0.20, -0.24, 0.24);
    const spineTwist = this.springs.spineTwist.step(twistTarget, dt);
    const spineArch = this.springs.spineArch.step(archTarget, dt);

    // Hips counter-bank roll & running sway
    this._applyBoneDelta('Hips', isRun ? 0.06 : 0, isRun ? runTwist * 0.45 : 0, mode === 'wingsuit' ? -bank * 0.14 : mode === 'canopy' ? bank * 0.12 : 0);
    this._applyBoneDelta('Spine', spineArch * 0.35 + breath * 0.5, spineTwist * 0.35, 0);
    this._applyBoneDelta('Spine1', spineArch * 0.35 + breath, spineTwist * 0.45, 0);
    this._applyBoneDelta('Spine2', spineArch * 0.30 - breath * 0.4, spineTwist * 0.45, runBounce * 0.35);

    // Clavicle lead (supports harness under canopy/pickup; dips asymmetrically into wingsuit turns!)
    if (mode === 'canopy' || mode === 'pickup') {
      this._applyBoneDelta('Shoulder_L', 0, 0, -0.18);
      this._applyBoneDelta('Shoulder_R', 0, 0, 0.18);
    } else if (mode === 'wingsuit') {
      this._applyBoneDelta('Shoulder_L', 0, -bank * 0.08, bank * 0.10);
      this._applyBoneDelta('Shoulder_R', 0, -bank * 0.08, bank * 0.10);
    } else if (mode === 'door') {
      this._applyBoneDelta('Shoulder_L', 0.06, -0.06, 0.05);
      this._applyBoneDelta('Shoulder_R', 0.10, 0.12, -0.05);
    } else {
      this._resetBone('Shoulder_L');
      this._resetBone('Shoulder_R');
    }

    // Neck leads head smoothly into look yaw/pitch
    const hYaw = this.springs.headYaw.step(headYaw, dt);
    const hPitch = this.springs.headPitch.step(headPitch + this.springs.nod.step(nodOffset, dt), dt);
    this._applyBoneDelta('Neck', hPitch * 0.38, hYaw * 0.42, 0);
    this._applyBoneDelta('Head', hPitch * 0.62, hYaw * 0.58, 0);

    // Loose swinging dorsal harness buckles whip in airflow until pack locks on
    const bL = this.bones.Buckle_L;
    const bR = this.bones.Buckle_R;
    if (bL && bR) {
      if (!hasPack) {
        const windAmp = THREE.MathUtils.clamp(speed / 48, 0.25, 1.35);
        const rxL = this.springs.buckleL.step(Math.sin(this.time * 19.3) * 0.55 * windAmp + bank * 0.35, dt);
        const rxR = this.springs.buckleR.step(Math.cos(this.time * 23.7) * 0.55 * windAmp + bank * 0.35, dt);
        this._applyBoneDelta('Buckle_L', rxL, 0, Math.sin(this.time * 11.1) * 0.32 * windAmp);
        this._applyBoneDelta('Buckle_R', rxR, 0, Math.cos(this.time * 13.7) * 0.32 * windAmp);
      } else {
        this._resetBone('Buckle_L');
        this._resetBone('Buckle_R');
      }
    }

    // Arm sweep / flinch brace springs + subtle high-speed airflow micro-flutter tremor
    const diveTuck = THREE.MathUtils.clamp((-pitch - 0.35) / 1.05, 0, 1);
    const lSweep = this.springs.leftArmSweep.step(diveTuck, dt);
    const rSweep = this.springs.rightArmSweep.step(diveTuck, dt);
    const braceL = this.springs.shoulderBraceL.step(flinchSide < 0 ? 1 : 0, dt);
    const braceR = this.springs.shoulderBraceR.step(flinchSide > 0 ? 1 : 0, dt);
    const aeroTremor = mode === 'wingsuit' ? Math.sin(this.time * 43.0) * 0.012 * THREE.MathUtils.clamp(speed / 65, 0, 1) : 0;

    // Default arm targets in bodyPivot local space (converted to world for unified 2-bone IK)
    this.root.updateMatrixWorld(true);
    let useLeftIK = false;
    let useRightIK = false;

    if (mode === 'door') {
      const spread = Math.min(1, doorLeapPhase * 1.6);
      _lTargetW.set(THREE.MathUtils.lerp(-0.46, -0.68, spread), 0.04 + vib + spread * 0.14, THREE.MathUtils.lerp(-0.26, -0.08, spread));
      _rTargetW.set(THREE.MathUtils.lerp(0.42, 0.68, spread), 0.16 + spread * 0.04, THREE.MathUtils.lerp(-0.48, -0.08, spread));
      useLeftIK = true;
      useRightIK = true;
    } else if (mode === 'landing') {
      if (landingAbsorb > 0.05) {
        // Protective athletic arm wrap into airbag/net cushion
        _lTargetW.set(-0.24, 0.22, -0.34);
        _rTargetW.set(0.24, 0.22, -0.34);
      } else if (landingReady > 0.35) {
        // Raised ready arms clipping Skyhook tether!
        const lift = (landingReady - 0.35) / 0.65;
        _lTargetW.set(-0.34, THREE.MathUtils.lerp(0.12, 0.72, lift), -0.16);
        _rTargetW.set(0.34, THREE.MathUtils.lerp(0.12, 0.72, lift), -0.16);
      } else {
        const swing = Math.sin(runPhase * Math.PI * 2) * 0.28;
        _lTargetW.set(-0.32, 0.04 + Math.abs(swing) * 0.12, swing - 0.12);
        _rTargetW.set(0.32, 0.04 + Math.abs(swing) * 0.12, -swing - 0.12);
      }
      useLeftIK = true;
      useRightIK = true;
    } else if (mode === 'pickup') {
      _lTargetW.set(-0.38, 0.76, -0.14);
      _rTargetW.set(0.38, 0.76, -0.14);
      useLeftIK = true;
      useRightIK = true;
    } else if (mode === 'wingsuit') {
      this._applyBoneDelta('UpperArm_L', 0.06 + aeroTremor, -lSweep * 0.58 + braceL * 0.18, -lSweep * 0.22 - braceL * 0.14);
      this._applyBoneDelta('LowerArm_L', 0.0, -0.12 - lSweep * 0.28, aeroTremor * 1.4);
      this._applyBoneDelta('UpperArm_R', 0.06 - aeroTremor, rSweep * 0.58 - braceR * 0.18, rSweep * 0.22 + braceR * 0.14);
      this._applyBoneDelta('LowerArm_R', 0.0, 0.12 + rSweep * 0.28, -aeroTremor * 1.4);
    } else {
      this._resetBone('UpperArm_L');
      this._resetBone('LowerArm_L');
      this._resetBone('UpperArm_R');
      this._resetBone('LowerArm_R');
    }

    if (useLeftIK) this.bodyPivot.localToWorld(_lTargetW);
    if (useRightIK) this.bodyPivot.localToWorld(_rTargetW);

    if (reachTargetWorld && reachWeight > 0.01) {
      if (this.bones.UpperArm_R) {
        this.bones.UpperArm_R.getWorldPosition(_shW);
        const maxR = this.upperArmLen + this.lowerArmLen - 0.012;
        _handTargetW.copy(reachTargetWorld);
        const d = _handTargetW.distanceTo(_shW);
        if (d > maxR) {
          _handTargetW.sub(_shW).multiplyScalar(maxR / d).add(_shW);
        }
        if (reachWeight < 0.99 && this.bones.Hand_R) {
          this.bones.Hand_R.getWorldPosition(_vC);
          _handTargetW.lerp(_vC, 1 - reachWeight);
        }
        _poleW.set(0.75, 0.45, 0.35).applyQuaternion(this.bodyPivot.getWorldQuaternion(_deltaQ));
        this._solveBoneChainIK('UpperArm_R', 'LowerArm_R', 'Hand_R', _handTargetW, _poleW);
        this.bones.Hand_R.getWorldPosition(_hdW);
        this.lastHandErrorCm = _hdW.distanceTo(reachTargetWorld) * 100;
      }
      this._curlFingers('R', handCurl);
    } else if (mode === 'canopy' && canopyTogglesWorld) {
      const bq = this.bodyPivot.getWorldQuaternion(_deltaQ);
      _poleW.set(-0.6, -0.2, 0.5).applyQuaternion(bq);
      this._solveBoneChainIK('UpperArm_L', 'LowerArm_L', 'Hand_L', canopyTogglesWorld.left, _poleW);
      _poleW.set(0.6, -0.2, 0.5).applyQuaternion(bq);
      this._solveBoneChainIK('UpperArm_R', 'LowerArm_R', 'Hand_R', canopyTogglesWorld.right, _poleW);
      this._curlFingers('L', 0.88);
      this._curlFingers('R', 0.88);
      this.lastHandErrorCm = 0;
    } else {
      const bq = this.bodyPivot.getWorldQuaternion(_deltaQ);
      if (useRightIK) {
        _poleW.set(0.65, -0.35, 0.55).applyQuaternion(bq);
        this._solveBoneChainIK('UpperArm_R', 'LowerArm_R', 'Hand_R', _rTargetW, _poleW);
      }
      this._curlFingers('R', handCurl);
      this.lastHandErrorCm = 0;
    }

    if (useLeftIK && !(mode === 'canopy' && canopyTogglesWorld)) {
      const bq = this.bodyPivot.getWorldQuaternion(_deltaQ);
      _poleW.set(-0.65, -0.35, 0.55).applyQuaternion(bq);
      this._solveBoneChainIK('UpperArm_L', 'LowerArm_L', 'Hand_L', _lTargetW, _poleW);
      this._curlFingers('L', isRun ? 0.65 : 0.25);
    } else if (!(mode === 'canopy' && canopyTogglesWorld)) {
      this._curlFingers('L', 0.22);
    }

    // Leg & foot articulation (true 2-bone leg IK on landing + dynamic flare/prep/dive poses!)
    if (mode === 'canopy') {
      const prep = THREE.MathUtils.clamp((14 - agl) / 10, 0, 1);
      const bend = prep * 0.42 + flare * 0.16;
      this._applyBoneDelta('UpperLeg_L', -0.28 - bend + Math.sin(this.time * 2.2) * 0.04, 0, 0.03);
      this._applyBoneDelta('LowerLeg_L', 0.42 - prep * 0.22, 0, 0);
      this._applyBoneDelta('Foot_L', -0.18 + prep * 0.22, 0, 0);
      this._applyBoneDelta('UpperLeg_R', -0.24 - bend * 0.85 + Math.cos(this.time * 2.2) * 0.04, 0, -0.03);
      this._applyBoneDelta('LowerLeg_R', 0.46 - prep * 0.26, 0, 0);
      this._applyBoneDelta('Foot_R', -0.14 + prep * 0.22, 0, 0);
    } else if (mode === 'landing' && leftFootWorld && rightFootWorld) {
      if (landingAbsorb > 0.08) {
        const t = landingAbsorb;
        this._applyBoneDelta('UpperLeg_L', -0.85 * t, 0, -0.08 * t);
        this._applyBoneDelta('LowerLeg_L', 1.25 * t, 0, 0);
        this._applyBoneDelta('Foot_L', -0.35 * t, 0, 0);
        this._applyBoneDelta('UpperLeg_R', -0.80 * t, 0, 0.08 * t);
        this._applyBoneDelta('LowerLeg_R', 1.20 * t, 0, 0);
        this._applyBoneDelta('Foot_R', -0.35 * t, 0, 0);
      } else {
        const bq = this.bodyPivot.getWorldQuaternion(_deltaQ);
        _poleW.set(0, 0, -1).applyQuaternion(bq); // Knee bends forward (-Z local)
        this._solveBoneChainIK('UpperLeg_L', 'LowerLeg_L', 'Foot_L', leftFootWorld, _poleW);
        this._solveBoneChainIK('UpperLeg_R', 'LowerLeg_R', 'Foot_R', rightFootWorld, _poleW);
        const stepAng = Math.sin(runPhase * Math.PI * 2) * (1 - landingReady);
        this._applyBoneDelta('Foot_L', stepAng * 0.24, 0, 0);
        this._applyBoneDelta('Foot_R', -stepAng * 0.24, 0, 0);
      }
    } else if (mode === 'door') {
      const ext = Math.min(1, doorLeapPhase * 1.4);
      this._applyBoneDelta('UpperLeg_L', THREE.MathUtils.lerp(-0.24 + vib, 0.16, ext), 0, THREE.MathUtils.lerp(-0.04, -0.10, ext));
      this._applyBoneDelta('LowerLeg_L', THREE.MathUtils.lerp(0.34, 0.08, ext), 0, 0);
      this._applyBoneDelta('Foot_L', THREE.MathUtils.lerp(-0.10, 0.32, ext), 0, 0);
      this._applyBoneDelta('UpperLeg_R', THREE.MathUtils.lerp(0.22, 0.14, ext), 0, THREE.MathUtils.lerp(0.04, 0.10, ext));
      this._applyBoneDelta('LowerLeg_R', THREE.MathUtils.lerp(0.30, 0.08, ext), 0, 0);
      this._applyBoneDelta('Foot_R', THREE.MathUtils.lerp(-0.08, 0.32, ext), 0, 0);
    } else if (mode === 'pickup') {
      const lag = Math.sin(this.time * 2.8) * 0.12 * pickupLiftPhase;
      const trail = pickupLiftPhase;
      this._applyBoneDelta('UpperLeg_L', 0.26 * trail + lag, 0, -0.04);
      this._applyBoneDelta('LowerLeg_L', 0.34 * trail + Math.abs(lag) * 0.45, 0, 0);
      this._applyBoneDelta('Foot_L', 0.36 * trail, 0, 0);
      this._applyBoneDelta('UpperLeg_R', 0.22 * trail - lag, 0, 0.04);
      this._applyBoneDelta('LowerLeg_R', 0.38 * trail + Math.abs(lag) * 0.45, 0, 0);
      this._applyBoneDelta('Foot_R', 0.34 * trail, 0, 0);
    } else if (mode === 'wingsuit') {
      const corr = bank * 0.14 + Math.sin(this.time * 7.5) * 0.02;
      const footPoint = THREE.MathUtils.lerp(-0.18, 0.42, diveTuck); // Streamlined toes pointed during dive!
      this._applyBoneDelta('UpperLeg_L', 0.04 + corr * 0.35 - (1 - diveTuck) * 0.06, 0, -0.10 - corr * 0.16);
      this._applyBoneDelta('LowerLeg_L', 0.10 + (1 - diveTuck) * 0.16 + Math.abs(corr) * 0.2, 0, 0);
      this._applyBoneDelta('Foot_L', footPoint + aeroTremor, 0, 0);
      this._applyBoneDelta('UpperLeg_R', 0.04 - corr * 0.35 - (1 - diveTuck) * 0.06, 0, 0.10 - corr * 0.16);
      this._applyBoneDelta('LowerLeg_R', 0.10 + (1 - diveTuck) * 0.16 + Math.abs(corr) * 0.2, 0, 0);
      this._applyBoneDelta('Foot_R', footPoint - aeroTremor, 0, 0);
    } else {
      this._resetBone('UpperLeg_L');
      this._resetBone('LowerLeg_L');
      this._resetBone('Foot_L');
      this._resetBone('UpperLeg_R');
      this._resetBone('LowerLeg_R');
      this._resetBone('Foot_R');
    }

    // Morph-target wing membranes: asymmetric bank tension, inflation & travelling airspeed ripples!
    const leapInflate = mode === 'door' ? Math.max(0, (doorLeapPhase - 0.3) / 0.7) : 0;
    const targetDrape = mode === 'door' ? (1 - leapInflate) : isUpright ? 1.0 : Math.max(lSweep * 0.38, reachWeight * 0.32);
    this.drapeWeight += (targetDrape - this.drapeWeight) * Math.min(1, dt * 8.0);
    const spdNorm = THREE.MathUtils.clamp(speed / 68, 0.08, 1.0);
    const freq = 15 + spdNorm * 36;
    const bankRipple = Math.min(0.28, Math.abs(bank) * 0.26);
    const flutterAmp = (isUpright ? 0.05 : 0.32 + spdNorm * 0.62 + bankRipple) * (1 - this.drapeWeight * 0.78);
    const flutA = Math.max(0, 0.5 + 0.5 * Math.sin(this.time * freq) * Math.cos(this.time * freq * 0.371)) * flutterAmp;
    const flutB = Math.max(0, 0.5 + 0.5 * Math.sin(this.time * freq * 1.618 + 1.1)) * flutterAmp;

    this._setWingMorph('Wings_Draped', this.drapeWeight);
    this._setWingMorph('Wings_Inflated', (1 - this.drapeWeight) * Math.min(1, spdNorm * 1.08));
    this._setWingMorph('Wings_FlutterA', flutA);
    this._setWingMorph('Wings_FlutterB', flutB);

    this.root.updateMatrixWorld(true);
  }

  hipsLocal(worldPt) {
    _vD.copy(worldPt);
    const ref = this.bones.Hips || this.bodyPivot;
    return ref.worldToLocal(_vD);
  }
}
