// Jolt Physics WASM v1.1.2 wrapper with fixed 60 Hz stepping, CCD, ContactListenerJS,
// zero per-step WASM allocations, and clean per-route body teardown.
import initJolt from 'jolt-physics';

export const LAYER_STATIC = 0;
export const LAYER_MOVING = 1;
export const LAYER_PILOT = 2;
export const LAYER_PACK = 3;
const NUM_OBJECT_LAYERS = 4;
const NUM_BROAD_PHASE_LAYERS = 2;
const BP_NON_MOVING = 0;
const BP_MOVING = 1;

export class JoltWorld {
  constructor() {
    this.Jolt = null;
    this.joltInterface = null;
    this.physicsSystem = null;
    this.bodyInterface = null;
    this.narrowPhase = null;
    this.contactListener = null;

    // Filters kept alive for Jolt lifetime
    this.bpInterface = null;
    this.objVsBpFilter = null;
    this.objPairFilter = null;
    this.staticOnlyBpFilter = null;
    this.staticOnlyObjFilter = null;
    this.allObjFilter = null;
    this.allBpFilter = null;
    this.defaultBodyFilter = null;
    this.defaultShapeFilter = null;
    this.raySettings = null;
    this.rayCollector = null;

    // Scratch math objects (reused every step — zero allocations in 60 Hz loop)
    this.tmpVec3A = null;
    this.tmpVec3B = null;
    this.tmpVec3C = null;
    this.tmpRVec3 = null;
    this.tmpQuat = null;
    this.tmpRay = null;

    // Tracked bodies for cleanup & contacts
    this.routeBodies = [];
    this.persistentBodies = [];
    this.bodyMeta = new Map(); // ptr/index -> { role, tag }

    // Contact event buffers drained each physics step
    this.pilotContacts = [];
    this.packContacts = [];
    this._pilotBodyIndex = -1;
    this._packBodyIndex = -1;
    this._contactWarned = false;
    this.ready = false;
  }

  async init(onStatus) {
    if (this.ready) return;
    onStatus?.('Loading physics engine…');
    this.Jolt = await initJolt({
      locateFile: (path) => `./vendor/${path}`,
    });
    const J = this.Jolt;

    const settings = new J.JoltSettings();
    settings.mMaxBodies = 4096;
    settings.mMaxBodyPairs = 4096;
    settings.mMaxContactConstraints = 2048;

    this.objPairFilter = new J.ObjectLayerPairFilterTable(NUM_OBJECT_LAYERS);
    this.objPairFilter.EnableCollision(LAYER_STATIC, LAYER_MOVING);
    this.objPairFilter.EnableCollision(LAYER_STATIC, LAYER_PILOT);
    this.objPairFilter.EnableCollision(LAYER_STATIC, LAYER_PACK);
    this.objPairFilter.EnableCollision(LAYER_MOVING, LAYER_PILOT);
    this.objPairFilter.EnableCollision(LAYER_MOVING, LAYER_PACK);
    this.objPairFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);
    // Pilot and pack are resolved by the catch sequence (no hard bounce pushing pack away)

    this.bpInterface = new J.BroadPhaseLayerInterfaceTable(NUM_OBJECT_LAYERS, NUM_BROAD_PHASE_LAYERS);
    const bpNonMoving = new J.BroadPhaseLayer(BP_NON_MOVING);
    const bpMoving = new J.BroadPhaseLayer(BP_MOVING);
    this.bpInterface.MapObjectToBroadPhaseLayer(LAYER_STATIC, bpNonMoving);
    this.bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);
    this.bpInterface.MapObjectToBroadPhaseLayer(LAYER_PILOT, bpMoving);
    this.bpInterface.MapObjectToBroadPhaseLayer(LAYER_PACK, bpMoving);
    J.destroy(bpNonMoving);
    J.destroy(bpMoving);

    this.objVsBpFilter = new J.ObjectVsBroadPhaseLayerFilterTable(
      this.bpInterface,
      NUM_BROAD_PHASE_LAYERS,
      this.objPairFilter,
      NUM_OBJECT_LAYERS
    );

    settings.mBroadPhaseLayerInterface = this.bpInterface;
    settings.mObjectVsBroadPhaseLayerFilter = this.objVsBpFilter;
    settings.mObjectLayerPairFilter = this.objPairFilter;

    this.joltInterface = new J.JoltInterface(settings);
    J.destroy(settings);

    this.physicsSystem = this.joltInterface.GetPhysicsSystem();
    this.bodyInterface = this.physicsSystem.GetBodyInterface();
    this.narrowPhase = this.physicsSystem.GetNarrowPhaseQuery();

    this.physicsSystem.SetGravity(new J.Vec3(0, -9.81, 0));

    // Reusable raycast & scratch objects
    this.tmpVec3A = new J.Vec3(0, 0, 0);
    this.tmpVec3B = new J.Vec3(0, 0, 0);
    this.tmpVec3C = new J.Vec3(0, 0, 0);
    this.tmpRVec3 = new J.RVec3(0, 0, 0);
    this.tmpQuat = new J.Quat(0, 0, 0, 1);
    this.tmpRay = new J.RRayCast();
    this.raySettings = new J.RayCastSettings();
    this.rayCollector = new J.CastRayClosestHitCollisionCollector();
    this.allBpFilter = new J.BroadPhaseLayerFilter();
    this.allObjFilter = new J.ObjectLayerFilter();
    this.staticOnlyObjFilter = new J.SpecifiedObjectLayerFilter(LAYER_STATIC);
    this.defaultBodyFilter = new J.BodyFilter();
    this.defaultShapeFilter = new J.ShapeFilter();

    this._installContactListener();
    this.ready = true;
  }

  _installContactListener() {
    const J = this.Jolt;
    const listener = new J.ContactListenerJS();
    const self = this;

    const handleContact = (body1Ptr, body2Ptr, manifoldPtr) => {
      try {
        const b1 = J.wrapPointer(body1Ptr, J.Body);
        const b2 = J.wrapPointer(body2Ptr, J.Body);
        const idx1 = b1.GetID().GetIndexAndSequenceNumber();
        const idx2 = b2.GetID().GetIndexAndSequenceNumber();
        const isPilot1 = idx1 === self._pilotBodyIndex;
        const isPilot2 = idx2 === self._pilotBodyIndex;
        const isPack1 = idx1 === self._packBodyIndex;
        const isPack2 = idx2 === self._packBodyIndex;
        if (!isPilot1 && !isPilot2 && !isPack1 && !isPack2) return;

        const m = J.wrapPointer(manifoldPtr, J.ContactManifold);
        const n = m.mWorldSpaceNormal;
        const nx = n.GetX(), ny = n.GetY(), nz = n.GetZ();
        const v1 = b1.GetLinearVelocity();
        const v2 = b2.GetLinearVelocity();
        const rvx = v1.GetX() - v2.GetX();
        const rvy = v1.GetY() - v2.GetY();
        const rvz = v1.GetZ() - v2.GetZ();
        const relNormalSpeed = Math.abs(rvx * nx + rvy * ny + rvz * nz);

        if (isPilot1 || isPilot2) {
          const pv = isPilot1 ? v1 : v2;
          const sign = isPilot1 ? -1 : 1;
          const otherIdx = isPilot1 ? idx2 : idx1;
          const meta = self.bodyMeta.get(otherIdx);
          self.pilotContacts.push({
            nx: nx * sign,
            ny: ny * sign,
            nz: nz * sign,
            speed: relNormalSpeed,
            totalSpeed: Math.hypot(pv.GetX(), pv.GetY(), pv.GetZ()),
            tag: meta?.tag || 'rock',
          });
        }

        if (isPack1 || isPack2) {
          const otherIdx = isPack1 ? idx2 : idx1;
          const meta = self.bodyMeta.get(otherIdx);
          self.packContacts.push({
            nx,
            ny,
            nz,
            speed: relNormalSpeed,
            tag: meta?.tag || 'rock',
          });
        }
      } catch (err) {
        if (!self._contactWarned) {
          self._contactWarned = true;
          console.warn('Jolt contact handler error:', err);
        }
      }
    };

    listener.OnContactValidate = () => J.ValidateResult_AcceptAllContactsForThisBodyPair;
    listener.OnContactAdded = handleContact;
    listener.OnContactPersisted = handleContact;
    listener.OnContactRemoved = () => {};

    this.contactListener = listener;
    this.physicsSystem.SetContactListener(listener);
  }

  _registerBody(bodyId, role, tag, isPersistent = false) {
    const idx = bodyId.GetIndexAndSequenceNumber();
    this.bodyMeta.set(idx, { role, tag });
    if (role === 'pilot') this._pilotBodyIndex = idx;
    if (role === 'pack') this._packBodyIndex = idx;
    if (isPersistent) this.persistentBodies.push(bodyId);
    else this.routeBodies.push(bodyId);
    return bodyId;
  }

  addStaticBox(x, y, z, hx, hy, hz, qx = 0, qy = 0, qz = 0, qw = 1, tag = 'rock', friction = 0.5, restitution = 0.25) {
    const J = this.Jolt;
    this.tmpVec3A.Set(hx, hy, hz);
    const shape = new J.BoxShape(this.tmpVec3A, 0.05);
    this.tmpRVec3.Set(x, y, z);
    this.tmpQuat.Set(qx, qy, qz, qw);
    const cs = new J.BodyCreationSettings(shape, this.tmpRVec3, this.tmpQuat, J.EMotionType_Static, LAYER_STATIC);
    cs.mFriction = friction;
    cs.mRestitution = restitution;
    const body = this.bodyInterface.CreateBody(cs);
    J.destroy(cs);
    if (!body) return null;
    const id = body.GetID();
    this.bodyInterface.AddBody(id, J.EActivation_DontActivate);
    return this._registerBody(id, 'static', tag);
  }

  addStaticMesh(positions, indices, tag = 'terrain', friction = 0.55, restitution = 0.22) {
    const J = this.Jolt;
    const triList = new J.TriangleList();
    const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(positions.length / 9);
    triList.reserve(triCount);

    const v1 = new J.Vec3(0, 0, 0);
    const v2 = new J.Vec3(0, 0, 0);
    const v3 = new J.Vec3(0, 0, 0);

    for (let i = 0; i < triCount; i++) {
      const i0 = indices ? indices[i * 3] * 3 : i * 9;
      const i1 = indices ? indices[i * 3 + 1] * 3 : i * 9 + 3;
      const i2 = indices ? indices[i * 3 + 2] * 3 : i * 9 + 6;
      const x1 = positions[i0], y1 = positions[i0 + 1], z1 = positions[i0 + 2];
      const x2 = positions[i1], y2 = positions[i1 + 1], z2 = positions[i1 + 2];
      const x3 = positions[i2], y3 = positions[i2 + 1], z3 = positions[i2 + 2];

      // Skip degenerate triangles
      const ax = x2 - x1, ay = y2 - y1, az = z2 - z1;
      const bx = x3 - x1, by = y3 - y1, bz = z3 - z1;
      const cx = ay * bz - az * by;
      const cy = az * bx - ax * bz;
      const cz = ax * by - ay * bx;
      if (cx * cx + cy * cy + cz * cz < 1e-4) continue;

      v1.Set(x1, y1, z1);
      v2.Set(x2, y2, z2);
      v3.Set(x3, y3, z3);
      const tri = new J.Triangle(v1, v2, v3, 0);
      triList.push_back(tri);
      J.destroy(tri);
    }

    J.destroy(v1);
    J.destroy(v2);
    J.destroy(v3);

    if (triList.size() === 0) {
      J.destroy(triList);
      return null;
    }

    const shapeSettings = new J.MeshShapeSettings(triList);
    shapeSettings.Sanitize();
    const shapeResult = shapeSettings.Create();
    J.destroy(triList);
    J.destroy(shapeSettings);

    if (shapeResult.HasError()) {
      console.warn('Jolt MeshShape error:', shapeResult.GetError().c_str());
      return null;
    }
    const shape = shapeResult.Get();
    this.tmpRVec3.Set(0, 0, 0);
    this.tmpQuat.Set(0, 0, 0, 1);
    const cs = new J.BodyCreationSettings(shape, this.tmpRVec3, this.tmpQuat, J.EMotionType_Static, LAYER_STATIC);
    cs.mFriction = friction;
    cs.mRestitution = restitution;
    const body = this.bodyInterface.CreateBody(cs);
    J.destroy(cs);
    if (!body) return null;
    const id = body.GetID();
    this.bodyInterface.AddBody(id, J.EActivation_DontActivate);
    return this._registerBody(id, 'static', tag);
  }

  addKinematicBox(x, y, z, hx, hy, hz, tag = 'moving', friction = 0.28, restitution = 0.15) {
    const J = this.Jolt;
    this.tmpVec3A.Set(hx, hy, hz);
    const shape = new J.BoxShape(this.tmpVec3A, 0.04);
    this.tmpRVec3.Set(x, y, z);
    this.tmpQuat.Set(0, 0, 0, 1);
    const cs = new J.BodyCreationSettings(shape, this.tmpRVec3, this.tmpQuat, J.EMotionType_Kinematic, LAYER_MOVING);
    cs.mFriction = friction;
    cs.mRestitution = restitution;
    cs.mAllowSleeping = false;
    const body = this.bodyInterface.CreateBody(cs);
    J.destroy(cs);
    const id = body.GetID();
    this.bodyInterface.AddBody(id, J.EActivation_Activate);
    return this._registerBody(id, 'kinematic', tag);
  }

  createDynamicCapsule(radius, halfHeight, x, y, z, layer, role, isPersistent = false) {
    const J = this.Jolt;
    const shape = new J.CapsuleShape(halfHeight, radius);
    this.tmpRVec3.Set(x, y, z);
    this.tmpQuat.Set(0, 0, 0, 1);
    const cs = new J.BodyCreationSettings(shape, this.tmpRVec3, this.tmpQuat, J.EMotionType_Dynamic, layer);
    cs.mMotionQuality = J.EMotionQuality_LinearCast; // CCD for high speed
    cs.mAllowSleeping = false;
    cs.mLinearDamping = 0.04;
    cs.mAngularDamping = 0.25;
    cs.mFriction = 0.45;
    cs.mRestitution = 0.28;
    const body = this.bodyInterface.CreateBody(cs);
    J.destroy(cs);
    const id = body.GetID();
    this.bodyInterface.AddBody(id, J.EActivation_Activate);
    return this._registerBody(id, role, role, isPersistent);
  }

  createDynamicBox(hx, hy, hz, x, y, z, layer, role, isPersistent = false) {
    const J = this.Jolt;
    this.tmpVec3A.Set(hx, hy, hz);
    const shape = new J.BoxShape(this.tmpVec3A, 0.03);
    this.tmpRVec3.Set(x, y, z);
    this.tmpQuat.Set(0, 0, 0, 1);
    const cs = new J.BodyCreationSettings(shape, this.tmpRVec3, this.tmpQuat, J.EMotionType_Dynamic, layer);
    cs.mMotionQuality = J.EMotionQuality_LinearCast; // CCD for fast tumbling pack
    cs.mAllowSleeping = false;
    cs.mLinearDamping = 0.03;
    cs.mAngularDamping = 0.12;
    cs.mFriction = 0.34;
    cs.mRestitution = 0.42;
    const body = this.bodyInterface.CreateBody(cs);
    J.destroy(cs);
    const id = body.GetID();
    this.bodyInterface.AddBody(id, J.EActivation_Activate);
    return this._registerBody(id, role, role, isPersistent);
  }

  setBodyTransform(bodyId, x, y, z, qx, qy, qz, qw) {
    this.tmpRVec3.Set(x, y, z);
    this.tmpQuat.Set(qx, qy, qz, qw);
    this.bodyInterface.SetPositionAndRotation(bodyId, this.tmpRVec3, this.tmpQuat, this.Jolt.EActivation_Activate);
  }

  setBodyVelocity(bodyId, vx, vy, vz) {
    this.tmpVec3A.Set(vx, vy, vz);
    this.bodyInterface.SetLinearVelocity(bodyId, this.tmpVec3A);
  }

  setBodyAngularVelocity(bodyId, wx, wy, wz) {
    this.tmpVec3A.Set(wx, wy, wz);
    this.bodyInterface.SetAngularVelocity(bodyId, this.tmpVec3A);
  }

  setBodyGravityFactor(bodyId, factor) {
    this.bodyInterface.SetGravityFactor(bodyId, factor);
  }

  addBodyImpulse(bodyId, ix, iy, iz) {
    this.tmpVec3A.Set(ix, iy, iz);
    this.bodyInterface.AddImpulse(bodyId, this.tmpVec3A);
  }

  getBodyPosition(bodyId, out) {
    const p = this.bodyInterface.GetPosition(bodyId);
    out.x = p.GetX();
    out.y = p.GetY();
    out.z = p.GetZ();
    return out;
  }

  getBodyRotation(bodyId, out) {
    const q = this.bodyInterface.GetRotation(bodyId);
    out.x = q.GetX();
    out.y = q.GetY();
    out.z = q.GetZ();
    out.w = q.GetW();
    return out;
  }

  getBodyVelocity(bodyId, out) {
    const v = this.bodyInterface.GetLinearVelocity(bodyId);
    out.x = v.GetX();
    out.y = v.GetY();
    out.z = v.GetZ();
    return out;
  }

  getBodyCount() {
    return this.physicsSystem.GetNumBodies();
  }

  castRay(ox, oy, oz, dx, dy, dz, maxDist, staticOnly = false) {
    this.tmpRVec3.Set(ox, oy, oz);
    this.tmpVec3A.Set(dx * maxDist, dy * maxDist, dz * maxDist);
    this.tmpRay.mOrigin = this.tmpRVec3;
    this.tmpRay.mDirection = this.tmpVec3A;

    this.rayCollector.Reset();
    this.narrowPhase.CastRay(
      this.tmpRay,
      this.raySettings,
      this.rayCollector,
      this.allBpFilter,
      staticOnly ? this.staticOnlyObjFilter : this.allObjFilter,
      this.defaultBodyFilter,
      this.defaultShapeFilter
    );

    if (!this.rayCollector.HadHit()) return null;
    const hit = this.rayCollector.mHit;
    const frac = hit.mFraction;
    let tag = 'rock';
    let role = 'static';
    try {
      if (hit.mBodyID) {
        const meta = this.bodyMeta.get(hit.mBodyID.GetIndexAndSequenceNumber());
        if (meta) {
          tag = meta.tag;
          role = meta.role;
        }
      }
    } catch {
      // Fallback to default tag if binding omits mBodyID
    }
    return {
      distance: frac * maxDist,
      x: ox + dx * maxDist * frac,
      y: oy + dy * maxDist * frac,
      z: oz + dz * maxDist * frac,
      fraction: frac,
      tag,
      role,
    };
  }

  step(dt) {
    this.pilotContacts.length = 0;
    this.packContacts.length = 0;
    this.joltInterface.Step(dt, 1);
  }

  removeRouteBodies() {
    for (let i = 0; i < this.routeBodies.length; i++) {
      const id = this.routeBodies[i];
      this.bodyMeta.delete(id.GetIndexAndSequenceNumber());
      this.bodyInterface.RemoveBody(id);
      this.bodyInterface.DestroyBody(id);
    }
    this.routeBodies.length = 0;
  }
}
