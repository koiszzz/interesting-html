// 9-cell red & white ram-air canopy driven by Blender canopy.glb:
// - Origin at pilot riser attachment (0, 0, 0); crown at Y = +4.65 m
// - Morph-target cell-by-cell deployment (< 0.45 s): Deploy_Collapsed -> Deploy_CenterOnly -> Basis
// - Warm backlit translucency via emissive glow modulation
// - Morph-target ground crumple (Landed_Crumpled) resting naturally in the grass behind the pilot
import * as THREE from 'three';

export class Canopy {
  constructor(scene, canopyAsset) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.model = canopyAsset;
    this.root.add(this.model);

    this.skinMeshes = [];
    this.linesObj = this.model.getObjectByName('Canopy_Lines') || null;
    this.toggleL = this.model.getObjectByName('Toggle_L') || null;
    this.toggleR = this.model.getObjectByName('Toggle_R') || null;
    this.fabricMat = null;

    this.model.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
        this.skinMeshes.push(obj);
        obj.frustumCulled = false;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.name === 'CanopyFabric') {
          this.fabricMat = m;
          m.emissive.set('#8c2e12');
          m.emissiveIntensity = 0.08;
        }
      }
    });

    this.crumpling = false;
    this.crumpleProgress = 0;
    this.groundY = 0;
    this.groundAnchor = new THREE.Vector3();
    this.groundYaw = 0;
    this._tL = new THREE.Vector3();
    this._tR = new THREE.Vector3();
  }

  _setMorph(name, value) {
    const v = THREE.MathUtils.clamp(value, 0, 1);
    for (const mesh of this.skinMeshes) {
      const idx = mesh.morphTargetDictionary?.[name];
      if (idx !== undefined && mesh.morphTargetInfluences) {
        mesh.morphTargetInfluences[idx] = v;
      }
    }
  }

  reset() {
    this.root.visible = false;
    this.crumpling = false;
    this.crumpleProgress = 0;
    this.model.position.set(0, 0, 0);
    this.model.rotation.set(0, 0, 0);
    if (this.linesObj) {
      this.linesObj.visible = true;
      this.linesObj.scale.set(1, 1, 1);
    }
    this._setMorph('Deploy_Collapsed', 1);
    this._setMorph('Deploy_CenterOnly', 0);
    this._setMorph('Landed_Crumpled', 0);
  }

  startCrumple(groundY, anchorPos = null, yaw = null) {
    this.crumpling = true;
    this.crumpleProgress = 0;
    this.groundY = groundY;
    if (anchorPos) this.groundAnchor.copy(anchorPos);
    else this.groundAnchor.copy(this.root.position);
    this.groundYaw = yaw !== null ? yaw : this.root.rotation.y;
  }

  setSurfaceY(y) {
    this.groundY = y;
  }

  update(dt, pilotPos, pilotYaw, swayAngle, deploy, sunIntensity = 1.0, flare = 0, bank = 0) {
    if (deploy <= 0.01 && !this.crumpling) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    // Warm sunlit translucency sheen (restrained so it never clips or blooms)
    if (this.fabricMat) {
      this.fabricMat.emissiveIntensity = 0.04 + 0.14 * sunIntensity;
    }

    if (this.crumpling) {
      this.crumpleProgress = Math.min(1, this.crumpleProgress + dt * 0.72);
      const p = this.crumpleProgress;
      const ease = p * p * (3 - 2 * p);

      // Anchor canopy onto surface behind pilot (shifted backward so deflated chute never hovers across shoulders)
      const backX = Math.sin(this.groundYaw) * 1.45;
      const backZ = Math.cos(this.groundYaw) * 1.45;
      this.root.position.set(
        this.groundAnchor.x + backX * ease,
        THREE.MathUtils.lerp(this.groundAnchor.y + 0.25, this.groundY + 0.18, ease),
        this.groundAnchor.z + backZ * ease
      );
      this.root.rotation.set(0, this.groundYaw, 0);
      this._setMorph('Deploy_Collapsed', 0);
      this._setMorph('Deploy_CenterOnly', 0);
      this._setMorph('Brake_Flare', 0);
      this._setMorph('Landed_Crumpled', ease);
      if (this.linesObj) {
        this.linesObj.visible = ease < 0.72;
        this.linesObj.scale.set(1, Math.max(0.1, 1 - ease * 0.9), 1);
      }
      return;
    }

    this.root.position.copy(pilotPos);
    this.root.position.y += 0.22;
    this.root.rotation.set(-flare * 0.10, pilotYaw, -swayAngle);

    // Cell-by-cell opening: 0..0.45 Collapsed -> CenterOnly, 0.45..1.0 CenterOnly -> Basis
    const d = THREE.MathUtils.clamp(deploy, 0, 1);
    if (d < 0.45) {
      const u = d / 0.45;
      const e = 1 - Math.pow(1 - u, 2.4);
      this._setMorph('Deploy_Collapsed', 1 - e);
      this._setMorph('Deploy_CenterOnly', e);
    } else {
      const u = (d - 0.45) / 0.55;
      const e = 1 - Math.pow(1 - u, 2.6);
      this._setMorph('Deploy_Collapsed', 0);
      this._setMorph('Deploy_CenterOnly', 1 - e);
    }
    this._setMorph('Landed_Crumpled', 0);

    // Dynamic Brake_Flare trailing-edge deflection + subtle airspeed canopy breathing
    const breath = 0.04 * Math.sin(performance.now() * 0.008) * d;
    this._setMorph('Brake_Flare', THREE.MathUtils.clamp(flare * d + Math.max(0, breath) + Math.abs(bank) * 0.12 * d, 0, 1));

    if (this.linesObj) {
      this.linesObj.visible = true;
      const sy = THREE.MathUtils.lerp(0.32, 1.0, d);
      this.linesObj.scale.set(1, sy, 1);
    }
  }

  getSteeringTogglesWorld(bank = 0, flare = 0) {
    this.root.updateMatrixWorld(true);
    if (this.toggleL && this.toggleR) {
      this.toggleL.getWorldPosition(this._tL);
      this.toggleR.getWorldPosition(this._tR);
    } else {
      this._tL.set(-0.26, 0.72, 0.12).applyMatrix4(this.root.matrixWorld);
      this._tR.set(0.26, 0.72, 0.12).applyMatrix4(this.root.matrixWorld);
    }
    // Pull steering toggles visibly downward during bank turns & symmetric brake flare!
    const pullL = Math.max(0, -bank) * 0.28 + flare * 0.34;
    const pullR = Math.max(0, bank) * 0.28 + flare * 0.34;
    this._tL.y -= pullL;
    this._tR.y -= pullR;
    return { left: this._tL, right: this._tR };
  }
}
