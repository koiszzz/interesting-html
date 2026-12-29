// Procedural atmospheric sky dome with low sun disk, aerial haze,
// faint northern aurora (Blue Ice), crisp 128px visor cubemap & PMREM global IBL.
import * as THREE from 'three';

const SKY_PRESETS = {
  fjord: { top: '#244d73', mid: '#6f9cb8', horizon: '#f0b882', sunDir: [0.62, 0.22, -0.75], sunColor: '#fff0cc', aurora: 0 },
  canyon: { top: '#3c6e9c', mid: '#a79e8d', horizon: '#e6a56e', sunDir: [0.35, 0.62, -0.7], sunColor: '#fff7e0', aurora: 0 },
  storm: { top: '#141f29', mid: '#2b3e4f', horizon: '#4f6575', sunDir: [-0.4, 0.45, -0.8], sunColor: '#b7d7ec', aurora: 0 },
  city: { top: '#08101c', mid: '#162742', horizon: '#3c4257', sunDir: [0.2, 0.35, -0.9], sunColor: '#a6c4f0', aurora: 0 },
  glacier: { top: '#122c4a', mid: '#3a7ca5', horizon: '#9cd8f0', sunDir: [0.55, 0.32, -0.76], sunColor: '#e6f7ff', aurora: 0.9 },
  sinkhole: { top: '#1f5a73', mid: '#6ea8a1', horizon: '#d8e3c3', sunDir: [0.42, 0.56, -0.71], sunColor: '#fff3c9', aurora: 0 },
};

export class SkySystem {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      uTopColor: { value: new THREE.Color('#244d73') },
      uMidColor: { value: new THREE.Color('#6f9cb8') },
      uHorizonColor: { value: new THREE.Color('#f0b882') },
      uSunDir: { value: new THREE.Vector3(0.62, 0.22, -0.75).normalize() },
      uSunColor: { value: new THREE.Color('#fff0cc') },
      uAurora: { value: 0 },
      uTime: { value: 0 },
    };

    const geo = new THREE.SphereGeometry(3200, 32, 20);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uAurora;
        uniform float uTime;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.45, 0.68, h));
          col = mix(col, uTopColor, smoothstep(0.66, 0.96, h));

          // Subtle low-sun haze & HDR solar disk for crisp bloom & reflections
          float sunAmt = max(0.0, dot(d, normalize(uSunDir)));
          col += uSunColor * pow(sunAmt, 9.0) * 0.42;
          col += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * 2.2;

          // Faint aurora bands for Blue Ice
          if (uAurora > 0.01 && d.y > 0.08) {
            float wave = sin(d.x * 9.0 + uTime * 0.35 + sin(d.z * 6.0) * 1.2);
            float band = smoothstep(0.2, 0.9, wave) * smoothstep(0.08, 0.35, d.y) * smoothstep(0.85, 0.35, d.y);
            vec3 aCol = mix(vec3(0.18, 0.85, 0.68), vec3(0.28, 0.56, 0.95), 0.5 + 0.5 * sin(d.x * 5.0 - uTime * 0.2));
            col += aCol * band * 0.38 * uAurora;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.dome = new THREE.Mesh(geo, mat);
    this.scene.add(this.dome);

    // Upgraded 128px sky cubemap for sharp mirrored visor reflections + PMREM global IBL
    this.envRT = new THREE.WebGLCubeRenderTarget(128, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.cubeCam = new THREE.CubeCamera(1, 3800, this.envRT);
    this.scene.add(this.cubeCam);

    this.pmremGen = null;
    this.pmremRT = null;
  }

  applyRoute(routeId) {
    const p = SKY_PRESETS[routeId] || SKY_PRESETS.fjord;
    this.uniforms.uTopColor.value.set(p.top);
    this.uniforms.uMidColor.value.set(p.mid);
    this.uniforms.uHorizonColor.value.set(p.horizon);
    this.uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    this.uniforms.uSunColor.value.set(p.sunColor);
    this.uniforms.uAurora.value = p.aurora;
  }

  captureEnvMap(renderer, pos) {
    if (!this.pmremGen) {
      this.pmremGen = new THREE.PMREMGenerator(renderer);
      this.pmremGen.compileCubemapShader();
    }

    this.dome.position.copy(pos);
    this.cubeCam.position.copy(pos);
    const prevEnv = this.scene.environment;
    this.scene.environment = null;
    this.cubeCam.update(renderer, this.scene);
    this.scene.environment = prevEnv;

    const nextPMREM = this.pmremGen.fromCubemap(this.envRT.texture);
    if (this.pmremRT) this.pmremRT.dispose();
    this.pmremRT = nextPMREM;

    return {
      envMap: this.pmremRT.texture,
      visorCubeMap: this.envRT.texture,
    };
  }

  update(dt, pilotPos) {
    this.uniforms.uTime.value += dt;
    this.dome.position.copy(pilotPos);
  }
}
