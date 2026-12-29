// Jolt dynamic rigid-body parachute pack with invisible pacing & route-specific escape hooks.
import * as THREE from 'three';
import { LAYER_PACK } from '../physics/jolt-world.js';

const _target = new THREE.Vector3();
const _delta = new THREE.Vector3();

export class PackSim {
  constructor(joltWorld) {
    this.world = joltWorld;
    this.bodyId = joltWorld.createDynamicBox(0.24, 0.34, 0.16, 0, 900, -10, LAYER_PACK, 'pack', true);

    this.pos = new THREE.Vector3(0, 900, -10);
    this.prevPos = new THREE.Vector3(0, 900, -10);
    this.quat = new THREE.Quaternion();
    this.prevQuat = new THREE.Quaternion();
    this.vel = new THREE.Vector3(0, -10, -25);
    this.routeTime = 0;
    this.attached = false;
    this.caught = false;
    this.bounceEvents = [];
  }

  reset(startPos, initialVel) {
    this.pos.copy(startPos);
    this.prevPos.copy(startPos);
    this.vel.copy(initialVel);
    this.quat.identity();
    this.prevQuat.identity();
    this.routeTime = 0;
    this.attached = false;
    this.caught = false;
    this.bounceEvents.length = 0;

    this.world.setBodyGravityFactor(this.bodyId, 0.55);
    this.world.setBodyTransform(
      this.bodyId,
      startPos.x, startPos.y, startPos.z,
      0, 0, 0, 1
    );
    this.world.setBodyVelocity(this.bodyId, initialVel.x, initialVel.y, initialVel.z);
    this.world.setBodyAngularVelocity(this.bodyId, 2.2, 1.4, -1.8);
  }

  setKinematicTransform(pos, quat) {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    this.pos.copy(pos);
    this.quat.copy(quat);
    this.world.setBodyTransform(
      this.bodyId,
      pos.x, pos.y, pos.z,
      quat.x, quat.y, quat.z, quat.w
    );
  }

  step(dt, pilotPos, pilotVel, route, isDoorPhase = false) {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    this.bounceEvents.length = 0;

    if (this.attached) return { missed: false };
    this.routeTime += dt;

    // Drain pack bounce/slide contacts from Jolt
    for (let i = 0; i < this.world.packContacts.length; i++) {
      const c = this.world.packContacts[i];
      if (c.speed > 2.2) {
        this.bounceEvents.push({ speed: c.speed, tag: c.tag });
      }
    }

    if (isDoorPhase) {
      // Gently tumble out in front of the pilot from the cargo door
      this.world.getBodyPosition(this.bodyId, this.pos);
      this.world.getBodyRotation(this.bodyId, this.quat);
      this.world.getBodyVelocity(this.bodyId, this.vel);
      return { missed: false };
    }

    // Current Jolt state
    this.world.getBodyPosition(this.bodyId, this.pos);
    this.world.getBodyRotation(this.bodyId, this.quat);
    this.world.getBodyVelocity(this.bodyId, this.vel);

    // Distance to pilot for subtle, invisible chase pacing
    const dist = this.pos.distanceTo(pilotPos);

    // Let route script override or guide the pack (e.g., Canyon train roof, waterfall, avalanche)
    let routeStatus = null;
    if (route?.updatePack) {
      routeStatus = route.updatePack(this, dt, pilotPos, pilotVel, dist);
    }

    if (!routeStatus?.overrideVelocity) {
      // Default aerodynamic slipstream pull along the route corridor ahead of pilot
      if (route?.getPackGuidePoint) {
        route.getPackGuidePoint(this.routeTime, pilotPos, _target);
      } else {
        _target.set(pilotPos.x, pilotPos.y - 10, pilotPos.z - 22);
      }

      // Invisible pacing: waits slightly when far, glides ahead when close
      const speedMod = dist > 48 ? 0.58 : dist < 14 ? 1.18 : 0.92;
      _delta.subVectors(_target, this.pos);
      const dLen = _delta.length();
      if (dLen > 0.01) {
        const pullK = dist > 55 ? 2.6 : 1.5;
        this.vel.x += (_delta.x * pullK - this.vel.x * 0.25) * dt * speedMod;
        this.vel.z += (_delta.z * pullK - this.vel.z * 0.25) * dt * speedMod;
        const desiredY = Math.max(-74, Math.min(-5, pilotVel.y * speedMod + (_target.y - this.pos.y) * 1.4));
        this.vel.y += (desiredY - this.vel.y) * Math.min(1, dt * 2.2);
      }

      // Safety floor so the chase remains catchable unless a route specifically triggers a miss
      const floorY = (route?.getGroundHeight ? route.getGroundHeight(this.pos.x, this.pos.z) : 0) + 18;
      if (this.pos.y < floorY && !routeStatus?.allowGround) {
        this.vel.y = Math.max(this.vel.y, 8.5);
        this.pos.y = Math.max(this.pos.y, floorY - 2);
      }

      this.world.setBodyVelocity(this.bodyId, this.vel.x, this.vel.y, this.vel.z);
    }

    return { missed: Boolean(routeStatus?.missed), reason: routeStatus?.reason || null };
  }

  syncFromJolt() {
    if (this.attached) return;
    this.world.getBodyPosition(this.bodyId, this.pos);
    this.world.getBodyRotation(this.bodyId, this.quat);
    this.world.getBodyVelocity(this.bodyId, this.vel);
  }
}
