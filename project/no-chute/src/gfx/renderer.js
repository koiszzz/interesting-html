// Three.js WebGL2 renderer setup calibrated for Three.js r188 + Blender PBR GLB assets:
// - Global PMREM IBL environment per route (balanced ambient/hemi so PBR normals & roughness pop)
// - Dynamic shadow frustum tightening for razor-sharp close-up door/catch/landing shadows
// - Two camera-relative pilot rim lights (warm sleeve edge + cool helmet separation, Page 14)
import * as THREE from 'three';

const ENV_INTENSITY = {
  fjord: 0.85,
  sinkhole: 0.85,
  canyon: 0.90,
  glacier: 0.95,
  storm: 0.62,
  city: 0.48,
};

export class GameRenderer {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality !== 'low',
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#8eb2c7', 0.00048);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 7500);

    // Balanced sky/ground bounce fill (lowered so PMREM IBL + sun sculpt deep PBR shading!)
    this.hemiLight = new THREE.HemisphereLight('#c6e2f5', '#6b7d63', 0.95);
    this.scene.add(this.hemiLight);

    // Subtle shadow floor safety fill
    this.ambientLight = new THREE.AmbientLight('#b8cde0', 0.18);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight('#ffdfb0', 3.15);
    this.sunLight.position.set(140, 175, 110);
    this.sunLight.castShadow = quality !== 'low';
    const smSize = quality === 'high' ? 2048 : quality === 'medium' ? 1024 : 512;
    this.sunLight.shadow.mapSize.set(smSize, smSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    this._shadowHalfSize = 42;
    const d = this._shadowHalfSize;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Two camera-relative pilot readability rim lights (calibrated for r188 decay=2)
    this.warmRimLight = new THREE.PointLight('#ffc88a', 24, 20, 2);
    this.coolRimLight = new THREE.PointLight('#a8dbff', 20, 20, 2);
    this.scene.add(this.warmRimLight);
    this.scene.add(this.coolRimLight);

    // Projected ground contact shadow disc that grows & sharpens near touchdown
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 64;
    sCanvas.height = 64;
    const sctx = sCanvas.getContext('2d');
    const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    sg.addColorStop(0, 'rgba(0,0,0,0.68)');
    sg.addColorStop(0.55, 'rgba(0,0,0,0.28)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 64, 64);
    const sTex = new THREE.CanvasTexture(sCanvas);
    this.shadowBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: sTex, transparent: true, depthWrite: false, opacity: 0.72 })
    );
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadowBlob);

    this.sunOffset = new THREE.Vector3(140, 175, 110);
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._camBack = new THREE.Vector3();

    this.applyQuality(quality);
    this.resize();
  }

  applyQuality(quality) {
    this.quality = quality;
    const dpr = quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : quality === 'medium' ? Math.min(window.devicePixelRatio || 1, 1.35) : 1;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.sunLight.castShadow = quality !== 'low';
    const smSize = quality === 'high' ? 2048 : 1024;
    if (this.sunLight.shadow.mapSize.x !== smSize) {
      this.sunLight.shadow.mapSize.set(smSize, smSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  applyEnvironment(envMap, routeId) {
    this.scene.environment = envMap;
    this.scene.environmentIntensity = ENV_INTENSITY[routeId] ?? 0.85;
  }

  applyRouteLighting(routeMeta) {
    this.scene.fog.color.set(routeMeta.fogColor);
    this.scene.fog.density = routeMeta.fogDensity;
    this.hemiLight.color.set(routeMeta.ambientSky);
    this.hemiLight.groundColor.set(routeMeta.ambientGround);
    this.sunLight.color.set(routeMeta.sunColor);
    this.warmRimLight.color.set(routeMeta.rimWarm);
    this.coolRimLight.color.set(routeMeta.rimCool);

    if (routeMeta.id === 'city') {
      this.renderer.toneMappingExposure = 1.15;
      this.sunOffset.set(110, 180, 130);
      this.sunLight.intensity = 1.55;
      this.hemiLight.intensity = 0.75;
      this.ambientLight.color.set('#5a7ba8');
      this.ambientLight.intensity = 0.22;
      this.warmRimLight.intensity = 14;
      this.coolRimLight.intensity = 14;
    } else if (routeMeta.id === 'storm') {
      this.renderer.toneMappingExposure = 1.14;
      this.sunOffset.set(100, 190, 90);
      this.sunLight.intensity = 2.15;
      this.hemiLight.intensity = 0.88;
      this.ambientLight.color.set('#6b8ca3');
      this.ambientLight.intensity = 0.24;
      this.warmRimLight.intensity = 12;
      this.coolRimLight.intensity = 15;
    } else if (routeMeta.id === 'glacier') {
      this.renderer.toneMappingExposure = 1.05;
      this.sunOffset.set(150, 185, 110);
      this.sunLight.intensity = 2.75;
      this.hemiLight.intensity = 0.95;
      this.ambientLight.color.set('#8fd4f5');
      this.ambientLight.intensity = 0.14;
      this.warmRimLight.intensity = 6;
      this.coolRimLight.intensity = 7;
    } else if (routeMeta.id === 'canyon') {
      this.renderer.toneMappingExposure = 1.06;
      this.sunOffset.set(140, 210, 120);
      this.sunLight.intensity = 3.1;
      this.hemiLight.intensity = 0.92;
      this.ambientLight.color.set('#f0c29c');
      this.ambientLight.intensity = 0.14;
      this.warmRimLight.intensity = 6.5;
      this.coolRimLight.intensity = 5.5;
    } else {
      // Fjord sunrise & Sinkhole
      this.renderer.toneMappingExposure = 1.06;
      this.sunOffset.set(145, 165, 125);
      this.sunLight.intensity = 2.85;
      this.hemiLight.intensity = 0.86;
      this.ambientLight.color.set('#b8d6e8');
      this.ambientLight.intensity = 0.15;
      this.warmRimLight.intensity = 6.5;
      this.coolRimLight.intensity = 5.5;
    }
    this._baseSunIntensity = this.sunLight.intensity;
    this._baseWarmRimIntensity = this.warmRimLight.intensity;
    this._baseWarmRimColor = routeMeta.rimWarm;
  }

  updatePilotTracking(pilotPos, shadowPoint, agl, lightningBoost = 0, mode = 'wingsuit') {
    // Dynamically tighten shadow frustum during close-up hero moments
    const desiredD = (mode === 'door' || mode === 'catch' || mode === 'landing') ? 16 : 42;
    if (desiredD !== this._shadowHalfSize) {
      this._shadowHalfSize = desiredD;
      const sc = this.sunLight.shadow.camera;
      sc.left = -desiredD;
      sc.right = desiredD;
      sc.top = desiredD;
      sc.bottom = -desiredD;
      sc.updateProjectionMatrix();
    }

    this.sunLight.position.copy(pilotPos).add(this.sunOffset);
    this.sunLight.target.position.copy(pilotPos);
    this.sunLight.target.updateMatrixWorld();

    // Two camera-relative rim lights framing back, helmet & sleeves clearly
    this._camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this._camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this._camBack.set(0, 0, 1).applyQuaternion(this.camera.quaternion);

    this.warmRimLight.position
      .copy(pilotPos)
      .addScaledVector(this._camRight, -2.5)
      .addScaledVector(this._camUp, 1.5)
      .addScaledVector(this._camBack, 2.0);
    this.coolRimLight.position
      .copy(pilotPos)
      .addScaledVector(this._camRight, 2.5)
      .addScaledVector(this._camUp, 2.3)
      .addScaledVector(this._camBack, 1.9);

    if (lightningBoost > 0.02) {
      this.warmRimLight.color.set('#c4ebff');
      this.warmRimLight.intensity = (this._baseWarmRimIntensity || 34) + lightningBoost * 90;
      this.sunLight.intensity = (this._baseSunIntensity || 2.15) + lightningBoost * 4.5;
    } else if (this._baseSunIntensity !== undefined) {
      this.warmRimLight.color.set(this._baseWarmRimColor || '#ffc88a');
      this.warmRimLight.intensity = this._baseWarmRimIntensity;
      this.sunLight.intensity = this._baseSunIntensity;
    }

    const sScale = THREE.MathUtils.clamp(1.2 + agl * 0.055, 1.2, 6.2);
    this.shadowBlob.position.set(shadowPoint.x, shadowPoint.y + 0.06, shadowPoint.z);
    this.shadowBlob.scale.set(sScale * 1.15, sScale * 1.45, 1);
    this.shadowBlob.material.opacity = THREE.MathUtils.clamp(0.76 - agl * 0.008, 0.12, 0.78);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }
}
