// Body-pose wingsuit aerodynamics, proximity ground-effect, canopy deceleration, and Jolt sync.
import * as THREE from 'three';
import { PHYSICS } from '../config.js';
import { LAYER_PILOT } from '../physics/jolt-world.js';

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _quat = new THREE.Quaternion();
const OBSTACLE_TAGS = new Set(['building', 'rock', 'ice', 'steel', 'carrier_island', 'train', 'glass', 'wall']);

export class FlightSim {
  constructor(joltWorld) {
    this.world = joltWorld;
    this.bodyId = joltWorld.createDynamicCapsule(0.36, 0.56, 0, 900, 0, LAYER_PILOT, 'pilot', true);

    this.pos = new THREE.Vector3(0, 900, 0);
    this.prevPos = new THREE.Vector3(0, 900, 0);
    this.vel = new THREE.Vector3(0, -10, -28);
    this.quat = new THREE.Quaternion();
    this.prevQuat = new THREE.Quaternion();

    // Pilot attitude (radians)
    this.yaw = 0;        // 0 looks down -Z
    this.pitch = -0.34;  // negative pitches nose down (dive)
    this.bank = 0;       // positive banks right
    this.headYaw = 0;
    this.headPitch = 0;

    // Aerodynamic state
    this.speed = 32;
    this.horizontalSpeed = 28;
    this.verticalSpeed = -10;
    this.diveHold = 0;
    this.postureLabel = 'GLIDE';
    this.flareEnergy = 1.0;
    this.proximityFactor = 0; // 0..1 near rock/trees/water
    this.nearestObstacleDist = 99;
    this.flinchSide = 0; // -1 left rock, +1 right rock
    this.agl = 900;
    this.groundY = 0;
    this.shadowPoint = new THREE.Vector3(0, 0, 0);
    this.shadowValid = false;

    // Special manoeuvres
    this.rollTimer = 0;
    this.rollDuration = 0.55;
    this.rollDir = 1;
    this.spinRecoverTimer = 0;
    this.ragdollTimer = 0;
    this.ragdollMode = false;

    // Canopy state
    this.canopyOpen = false;
    this.canopyDeploy = 0; // 0 -> 1 in 0.42s
    this.canopyFlare = 0;
    this.openingHeightM = null;
    this.swayAngle = 0;
  }

  reset(startPos, initialYaw = 0, initialVel = null) {
    this.pos.copy(startPos);
    this.prevPos.copy(startPos);
    this.yaw = initialYaw;
    this.pitch = -0.44;
    this.bank = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.diveHold = 0;
    this.postureLabel = 'GLIDE';
    this.flareEnergy = 1.0;
    this.proximityFactor = 0;
    this.nearestObstacleDist = 99;
    this.flinchSide = 0;
    this.rollTimer = 0;
    this.spinRecoverTimer = 0;
    this.ragdollTimer = 0;
    this.ragdollMode = false;
    this.canopyOpen = false;
    this.canopyDeploy = 0;
    this.canopyFlare = 0;
    this.openingHeightM = null;
    this.swayAngle = 0;

    if (initialVel) {
      this.vel.copy(initialVel);
    } else {
      this.vel.set(-Math.sin(initialYaw) * 24, -8, -Math.cos(initialYaw) * 24);
    }
    this.speed = this.vel.length();
    this.horizontalSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.verticalSpeed = this.vel.y;
    this._buildQuat();
    this.prevQuat.copy(this.quat);

    this.world.setBodyGravityFactor(this.bodyId, 0);
    this.world.setBodyTransform(
      this.bodyId,
      this.pos.x, this.pos.y, this.pos.z,
      this.quat.x, this.quat.y, this.quat.z, this.quat.w
    );
    this.world.setBodyVelocity(this.bodyId, this.vel.x, this.vel.y, this.vel.z);
    this.world.setBodyAngularVelocity(this.bodyId, 0, 0, 0);
  }

  setKinematicPose(pos, yaw, pitch, bank) {
    this.prevPos.copy(this.pos);
    this.pos.copy(pos);
    this.yaw = yaw;
    this.pitch = pitch;
    this.bank = bank;
    this.prevQuat.copy(this.quat);
    this._buildQuat();
    this.world.setBodyTransform(
      this.bodyId,
      this.pos.x, this.pos.y, this.pos.z,
      this.quat.x, this.quat.y, this.quat.z, this.quat.w
    );
    this.world.setBodyVelocity(this.bodyId, 0, 0, 0);
  }

  triggerRoll(dir = 1) {
    if (this.canopyOpen || this.ragdollMode || this.rollTimer > 0) return false;
    this.rollTimer = this.rollDuration;
    this.rollDir = dir >= 0 ? 1 : -1;
    return true;
  }

  triggerCanopy() {
    if (this.canopyOpen || this.ragdollMode) return false;
    this.canopyOpen = true;
    this.canopyDeploy = 0.02;
    this.openingHeightM = Math.max(1, this.agl);
    return true;
  }

  enterRagdoll(impulseX = 0, impulseY = 6, impulseZ = 0) {
    this.ragdollMode = true;
    this.ragdollTimer = 0;
    this.world.setBodyGravityFactor(this.bodyId, 1.0);
    this.world.addBodyImpulse(this.bodyId, impulseX, impulseY, impulseZ);
    this.world.setBodyAngularVelocity(this.bodyId, 5.2, -3.6, 6.8);
  }

  _buildQuat() {
    let rollBonus = 0;
    if (this.rollTimer > 0) {
      const t = 1 - this.rollTimer / this.rollDuration;
      // Smooth ease-in-out full 360 degree roll
      const s = t * t * (3 - 2 * t);
      rollBonus = s * Math.PI * 2 * this.rollDir;
    }
    const spinBonus = this.spinRecoverTimer > 0
      ? Math.sin(this.spinRecoverTimer * 18) * this.spinRecoverTimer * 1.4
      : 0;
    _euler.set(this.pitch, this.yaw + spinBonus * 0.35, -this.bank + rollBonus + spinBonus, 'YXZ');
    _quat.setFromEuler(_euler);
    this.quat.copy(_quat);
  }

  updateSensing(routeTerrainHeight) {
    // Ground height via Jolt raycast with fallback to route analytical ground function
    const downHit = this.world.castRay(this.pos.x, this.pos.y + 0.5, this.pos.z, 0, -1, 0, 1200, true);
    const fallbackY = routeTerrainHeight ? routeTerrainHeight(this.pos.x, this.pos.z) : 0;
    if (downHit && downHit.y >= fallbackY - 2) {
      this.groundY = downHit.y;
      this.shadowPoint.set(downHit.x, downHit.y + 0.04, downHit.z);
      this.shadowValid = true;
    } else {
      this.groundY = fallbackY;
      this.shadowPoint.set(this.pos.x, fallbackY + 0.04, this.pos.z);
      this.shadowValid = true;
    }
    this.agl = Math.max(0, this.pos.y - this.groundY);

    // 5-ray proximity check (down, left, right, fwd-left, fwd-right)
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fx = -sinY, fz = -cosY;
    const rx = cosY, rz = -sinY;

    let minDist = this.agl;
    let flinch = 0;

    const rLeft = this.world.castRay(this.pos.x, this.pos.y, this.pos.z, -rx, -0.1, -rz, 14, true);
    if (rLeft && rLeft.distance < minDist) { minDist = rLeft.distance; flinch = -1; }

    const rRight = this.world.castRay(this.pos.x, this.pos.y, this.pos.z, rx, -0.1, rz, 14, true);
    if (rRight && rRight.distance < minDist) { minDist = rRight.distance; flinch = 1; }

    const rFL = this.world.castRay(this.pos.x, this.pos.y, this.pos.z, fx * 0.7 - rx * 0.7, -0.18, fz * 0.7 - rz * 0.7, 14, true);
    if (rFL && rFL.distance < minDist) { minDist = rFL.distance; flinch = -1; }

    const rFR = this.world.castRay(this.pos.x, this.pos.y, this.pos.z, fx * 0.7 + rx * 0.7, -0.18, fz * 0.7 + rz * 0.7, 14, true);
    if (rFR && rFR.distance < minDist) { minDist = rFR.distance; flinch = 1; }

    this.nearestObstacleDist = minDist;
    this.flinchSide = minDist < 6.5 ? flinch : 0;
    const rawProx = 1 - (minDist - PHYSICS.PROXIMITY_MIN) / (PHYSICS.PROXIMITY_MAX - PHYSICS.PROXIMITY_MIN);
    this.proximityFactor = Math.max(0, Math.min(1, rawProx));
  }

  _checkSweptObstacle(dt, isCanopy = false) {
    const speed = this.vel.length();
    if (speed < 1.5) return null;
    const dx = this.vel.x / speed;
    const dy = this.vel.y / speed;
    const dz = this.vel.z / speed;
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const probeDist = Math.max(isCanopy ? 1.45 : 1.35, speed * dt * 1.85);

    const hitC = this.world.castRay(this.pos.x, this.pos.y, this.pos.z, dx, dy, dz, probeDist, true);
    if (hitC && OBSTACLE_TAGS.has(hitC.tag)) {
      this.enterRagdoll(-dx * 9, Math.max(3.5, -dy * 6), -dz * 9);
      return { event: 'crash', reason: hitC.tag };
    }

    const hitL = this.world.castRay(this.pos.x - rx * 0.65, this.pos.y, this.pos.z - rz * 0.65, dx, dy, dz, probeDist, true);
    const hitR = this.world.castRay(this.pos.x + rx * 0.65, this.pos.y, this.pos.z + rz * 0.65, dx, dy, dz, probeDist, true);
    const sideHit = (hitL && OBSTACLE_TAGS.has(hitL.tag)) ? hitL : (hitR && OBSTACLE_TAGS.has(hitR.tag)) ? hitR : null;
    if (sideHit) {
      if (isCanopy || speed > 26) {
        this.enterRagdoll(-dx * 8, Math.max(3.2, -dy * 5), -dz * 8);
        return { event: 'crash', reason: sideHit.tag };
      }
      const away = sideHit === hitL ? 1 : -1;
      this.vel.x += rx * away * 12;
      this.vel.z += rz * away * 12;
      this.spinRecoverTimer = 0.7;
      return { event: 'glancing', reason: sideHit.tag };
    }
    return null;
  }

  stepWingsuit(dt, input, route, hasPack, routeGravityBoost = 0) {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);

    if (this.ragdollMode) {
      this.ragdollTimer += dt;
      this.world.getBodyPosition(this.bodyId, this.pos);
      this.world.getBodyRotation(this.bodyId, this.quat);
      this.world.getBodyVelocity(this.bodyId, this.vel);
      this.speed = this.vel.length();
      return { event: null };
    }

    // Drain pilot contacts from previous Jolt step
    let hitEvent = null;
    for (let i = 0; i < this.world.pilotContacts.length; i++) {
      const c = this.world.pilotContacts[i];
      if (c.speed >= PHYSICS.HARD_HIT_NORMAL_SPEED) {
        this.enterRagdoll(c.nx * 10, Math.max(4, c.ny * 10), c.nz * 10);
        return { event: 'crash', reason: c.tag };
      } else if (c.speed >= PHYSICS.LIGHT_HIT_NORMAL_SPEED && this.spinRecoverTimer <= 0) {
        this.spinRecoverTimer = 0.65;
        this.vel.x += c.nx * 7;
        this.vel.y += Math.max(2, c.ny * 6);
        this.vel.z += c.nz * 7;
        hitEvent = 'glancing';
      }
    }

    if (this.rollTimer > 0) this.rollTimer = Math.max(0, this.rollTimer - dt);
    if (this.spinRecoverTimer > 0) this.spinRecoverTimer = Math.max(0, this.spinRecoverTimer - dt);

    // Body-pose control targets
    const targetBank = input.bank * 0.92;
    const isFlaring = input.pitch < -0.15 && this.flareEnergy > 0.05;
    const isDiving = input.pitch > 0.12;

    if (input.pitch > 0.2) {
      this.diveHold = Math.min(1, this.diveHold + dt * 1.35 * input.pitch);
    } else {
      this.diveHold = Math.max(0, this.diveHold - dt * 2.8);
    }

    if (isFlaring) {
      this.flareEnergy = Math.max(0, this.flareEnergy - 0.42 * dt * Math.abs(input.pitch));
    } else {
      this.flareEnergy = Math.min(1, this.flareEnergy + 0.24 * dt);
    }

    const effPitchInput = isFlaring ? input.pitch * (0.4 + 0.6 * this.flareEnergy) : input.pitch;
    // Head anticipates the turn slightly before the body banks
    this.headYaw += (input.bank * 0.48 - this.headYaw) * Math.min(1, dt * 14);
    this.headPitch += ((hasPack && this.agl < 260 ? -0.35 : -effPitchInput * 0.28) - this.headPitch) * Math.min(1, dt * 10);

    const yawRate = THREE.MathUtils.lerp(1.28, 0.72, this.diveHold);
    this.bank += (targetBank - this.bank) * Math.min(1, dt * 7.2);
    this.yaw -= this.bank * (yawRate + (this.rollTimer > 0 ? 0.35 : 0)) * dt;

    // Physically decoupled wingsuit glide / flat flare / head-down vertical plunge
    let targetPitch = -0.44;
    let targetH = 34.0;
    let targetSink = 18.5;
    this.postureLabel = 'GLIDE';

    if (isDiving || this.diveHold > 0.02) {
      const d = Math.max(input.pitch > 0 ? input.pitch * 0.38 : 0, this.diveHold);
      if (d <= 0.35) {
        const u = d / 0.35;
        targetPitch = THREE.MathUtils.lerp(-0.44, -1.00, u);
        targetH = THREE.MathUtils.lerp(34.0, 22.0, u);
        targetSink = THREE.MathUtils.lerp(18.5, 48.0, u);
        this.postureLabel = 'DIVE';
      } else {
        const u = (d - 0.35) / 0.65;
        targetPitch = THREE.MathUtils.lerp(-1.00, -1.46, u);
        targetH = THREE.MathUtils.lerp(22.0, 4.8, u);
        targetSink = THREE.MathUtils.lerp(48.0, 74.0, u);
        this.postureLabel = 'VERTICAL';
      }
    } else if (isFlaring) {
      const flareAmt = Math.min(1, Math.abs(effPitchInput));
      targetPitch = THREE.MathUtils.lerp(-0.44, -0.18, flareAmt);
      targetH = THREE.MathUtils.lerp(34.0, 31.5, flareAmt);
      targetSink = THREE.MathUtils.lerp(18.5, 11.5, flareAmt);
      this.postureLabel = 'FLARE';
    }

    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 6.5);

    // Forward & right vectors
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // Proximity ground-effect softens only gentle/neutral flight (vertical plunge stays crisp)
    const proxScale = 1 - Math.min(1, this.diveHold * 2);
    const proxSpeedBoost = 1 + this.proximityFactor * 0.18 * proxScale;
    const proxLiftBoost = 1 + this.proximityFactor * 0.20 * proxScale;

    // Route wind / updrafts (e.g. Storm rising air)
    const wind = route?.getWindAt ? route.getWindAt(this.pos, this.agl) : null;
    const windX = wind ? wind.x : 0;
    const windY = wind ? wind.y : 0;
    const windZ = wind ? wind.z : 0;

    // Desired aerodynamic velocity vector
    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    const rollSlip = this.rollTimer > 0 ? this.rollDir * 11 * Math.sin((this.rollTimer / this.rollDuration) * Math.PI) : 0;
    const lateralSlide = this.bank * THREE.MathUtils.lerp(9.5, 15.0, this.diveHold) + rollSlip;

    const desVx = dirX * targetH * proxSpeedBoost + _right.x * lateralSlide + windX;
    const desVz = dirZ * targetH * proxSpeedBoost + _right.z * lateralSlide + windZ;
    const desVy = -(targetSink / proxLiftBoost + routeGravityBoost) + windY;

    const resp = Math.min(1, dt * 4.8);
    this.vel.x += (desVx - this.vel.x) * resp;
    this.vel.y += (desVy - this.vel.y) * resp;
    this.vel.z += (desVz - this.vel.z) * resp;

    // Hard speed cap 280 km/h (77.78 m/s)
    const curSpd = this.vel.length();
    if (curSpd > PHYSICS.MAX_DIVE_SPEED) {
      this.vel.multiplyScalar(PHYSICS.MAX_DIVE_SPEED / curSpd);
    }
    this.speed = this.vel.length();
    this.horizontalSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.verticalSpeed = this.vel.y;

    // Outer world safety containment (wide enough so real cliffs/buildings always collide first!)
    if (route?.constrainPilot) {
      const preX = this.pos.x;
      const preZ = this.pos.z;
      route.constrainPilot(this.pos, this.vel);
      if (this.pos.x !== preX || this.pos.z !== preZ) {
        this.world.setBodyTransform(
          this.bodyId,
          this.pos.x, this.pos.y, this.pos.z,
          this.quat.x, this.quat.y, this.quat.z, this.quat.w
        );
      }
    }

    // Swept 3-ray static obstacle collision check (catches skyscrapers/cliffs/bridges reliably!)
    const sweptHit = this._checkSweptObstacle(dt, false);
    if (sweptHit?.event === 'crash') return sweptHit;
    if (sweptHit?.event === 'glancing') hitEvent = 'glancing';

    // Drive Jolt pilot body strictly via velocity so CCD integrates & blocks walls instead of teleporting!
    this._buildQuat();
    this.world.setBodyVelocity(this.bodyId, this.vel.x, this.vel.y, this.vel.z);

    // Sync after Jolt step happens in syncFromJolt()
    return { event: hitEvent };
  }

  stepCanopy(dt, input, route) {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);

    this.canopyDeploy = Math.min(1, this.canopyDeploy + dt / PHYSICS.CANOPY_DEPLOY_TIME);
    const d = this.canopyDeploy;
    // Fast initial cell-by-cell braking so an 11–18 m pull is survivable
    const brake = d * d * (3 - 2 * d);

    this.bank += (input.bank * 0.38 - this.bank) * Math.min(1, dt * 4.5);
    this.yaw -= this.bank * 1.15 * dt;
    this.swayAngle += (this.bank * 0.28 - this.swayAngle) * Math.min(1, dt * 5.0);

    const flareInput = input.pitch < -0.1 ? Math.min(1, Math.abs(input.pitch)) : 0;
    const dropInput = input.pitch > 0.1 ? Math.min(1, input.pitch) : 0;
    const autoCushion = (this.agl < 6 && dropInput < 0.1) ? THREE.MathUtils.clamp((6 - this.agl) / 6, 0, 0.35) : 0;
    const flareTarget = Math.max(flareInput, autoCushion);
    this.canopyFlare += (flareTarget - this.canopyFlare) * Math.min(1, dt * 8.5);

    const desiredSink = dropInput > 0.05
      ? THREE.MathUtils.lerp(5.2, 11.8, dropInput)
      : Math.max(1.5, 5.2 - this.canopyFlare * 3.7);
    const desiredFwd = dropInput > 0.05
      ? THREE.MathUtils.lerp(8.2, 2.0, dropInput)
      : THREE.MathUtils.lerp(8.2, 2.6, this.canopyFlare);

    this.postureLabel = dropInput > 0.05 ? 'CANOPY DROP' : flareInput > 0.1 ? 'CANOPY FLARE' : 'CANOPY';

    const targetSink = THREE.MathUtils.lerp(
      Math.abs(Math.min(this.vel.y, -10)),
      desiredSink,
      brake * 0.85 + 0.15
    );
    const targetFwd = THREE.MathUtils.lerp(
      this.speed,
      desiredFwd,
      brake * 0.75 + 0.25
    );

    const dx = -Math.sin(this.yaw);
    const dz = -Math.cos(this.yaw);
    const wind = route?.getWindAt ? route.getWindAt(this.pos, this.agl) : null;

    const k = Math.min(1, dt * (5.5 + brake * 9.0));
    this.vel.x += (dx * targetFwd + (wind ? wind.x * 0.35 : 0) - this.vel.x) * k;
    this.vel.z += (dz * targetFwd + (wind ? wind.z * 0.35 : 0) - this.vel.z) * k;
    this.vel.y += (-targetSink - this.vel.y) * Math.min(1, dt * (4.0 + brake * 12.0));
    this.speed = this.vel.length();
    this.horizontalSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.verticalSpeed = this.vel.y;

    // Upright swinging under canopy
    this.pitch += (0.14 - this.pitch) * Math.min(1, dt * 6);
    this.headYaw += (input.bank * 0.3 - this.headYaw) * Math.min(1, dt * 8);
    this.headPitch += (-0.25 - this.headPitch) * Math.min(1, dt * 8);

    _euler.set(this.pitch, this.yaw, -this.swayAngle, 'YXZ');
    this.quat.setFromEuler(_euler);

    const sweptHit = this._checkSweptObstacle(dt, true);
    if (sweptHit?.event === 'crash') return sweptHit;

    this.world.setBodyVelocity(this.bodyId, this.vel.x, this.vel.y, this.vel.z);
    return { event: sweptHit?.event || null };
  }

  syncFromJolt(route) {
    this.world.getBodyPosition(this.bodyId, this.pos);
    this.world.getBodyVelocity(this.bodyId, this.vel);
    this.speed = this.vel.length();
    this.horizontalSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.verticalSpeed = this.vel.y;

    // Immediate obstacle contact resolution from Jolt CCD step
    if (!this.ragdollMode) {
      for (let i = 0; i < this.world.pilotContacts.length; i++) {
        const c = this.world.pilotContacts[i];
        if (OBSTACLE_TAGS.has(c.tag) && (c.speed >= PHYSICS.HARD_HIT_NORMAL_SPEED || (Math.abs(c.ny) < 0.58 && this.speed > 11))) {
          this.enterRagdoll(c.nx * 9, Math.max(3.5, c.ny * 8), c.nz * 9);
          return { touchdown: 'crash', reason: c.tag };
        }
      }
    }

    this.updateSensing(route?.getGroundHeight);

    // Check cushion/net/water/ground touchdown
    if (this.agl <= 1.35 && !this.ragdollMode) {
      const td = route?.classifyTouchdown
        ? route.classifyTouchdown(this.pos.x, this.pos.y, this.pos.z)
        : { surface: 'open_ground', zone: null, safe: true, cushionType: null };

      // Stunt airbags & deceleration catch nets safely absorb landings even without canopy or on low pulls!
      if (td.cushionType === 'airbag' || td.cushionType === 'net') {
        return {
          touchdown: 'landed',
          sinkSpeed: Math.abs(this.vel.y),
          surface: td.surface,
          zone: td.zone,
          cushionType: td.cushionType,
          noChuteStunt: !this.canopyOpen,
          flared: this.canopyFlare > 0.3,
        };
      }
      if (!this.canopyOpen) {
        this.enterRagdoll(this.vel.x * 0.3, 6, this.vel.z * 0.3);
        return { touchdown: 'crash', reason: 'ground' };
      }
      if (td.surface === 'water' || !td.safe) {
        this.enterRagdoll(this.vel.x * 0.25, 2.5, this.vel.z * 0.25);
        return { touchdown: 'crash', reason: 'water' };
      }
      if (this.canopyDeploy < 0.65 && Math.abs(this.vel.y) > PHYSICS.CRASH_NO_CHUTE_SINK) {
        this.enterRagdoll(this.vel.x * 0.3, 5, this.vel.z * 0.3);
        return { touchdown: 'crash', reason: 'too_low' };
      }
      return {
        touchdown: 'landed',
        sinkSpeed: Math.abs(this.vel.y),
        surface: td.surface,
        zone: td.zone,
        cushionType: null,
        noChuteStunt: false,
        flared: this.canopyFlare > 0.3,
      };
    }
    return { touchdown: null };
  }
}
