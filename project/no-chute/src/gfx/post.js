// WebGL2 HDR HalfFloat + MSAA post-processing pipeline:
// - Selective HDR Bloom (quarter-res bright-pass + separable 9-tap Gaussian blur H/V)
// - Center stays crisp & sharp; ONLY peripheral edges blur with airspeed
// - Waterfall spray veil / storm lens rain / gentle vignette / lightning whiteout
// - Proper ACESFilmic tone mapping + sRGB conversion at composite end
import * as THREE from 'three';

const FULLSCREEN_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export class PostProcessor {
  constructor(renderer, scene, camera, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = true;
    this.quality = quality;

    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));

    this.target = this._createMainTarget(w, h, quality);
    this.bloomA = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.bloomB = new THREE.WebGLRenderTarget(bw, bh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    // 1. Bright-pass extraction (soft knee above 1.85 linear HDR)
    this.brightUniforms = {
      tInput: { value: this.target.texture },
      uThreshold: { value: 1.85 },
    };
    this.brightScene = new THREE.Scene();
    this.brightScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms: this.brightUniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: `
        uniform sampler2D tInput;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(tInput, vUv).rgb;
          float lum = max(col.r, max(col.g, col.b));
          float soft = clamp((lum - uThreshold + 0.25) / 0.50, 0.0, 1.0);
          float contrib = max(lum - uThreshold, 0.0) + soft * soft * 0.10;
          vec3 outCol = lum > 0.001 ? col * (contrib / lum) : vec3(0.0);
          gl_FragColor = vec4(min(outCol, vec3(6.0)), 1.0);
        }
      `,
    })));

    // 2. Separable 9-tap Gaussian blur pass (H then V)
    this.blurUniforms = {
      tInput: { value: this.bloomA.texture },
      uTexelDir: { value: new THREE.Vector2(1 / bw, 0) },
    };
    this.blurScene = new THREE.Scene();
    this.blurScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms: this.blurUniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: `
        uniform sampler2D tInput;
        uniform vec2 uTexelDir;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(tInput, vUv).rgb * 0.227027;
          c += texture2D(tInput, vUv + uTexelDir * 1.384615).rgb * 0.316216;
          c += texture2D(tInput, vUv - uTexelDir * 1.384615).rgb * 0.316216;
          c += texture2D(tInput, vUv + uTexelDir * 3.230769).rgb * 0.070270;
          c += texture2D(tInput, vUv - uTexelDir * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    })));

    // 3. Final HDR composite + ACES Filmic tone mapping + sRGB conversion
    this.uniforms = {
      tColor: { value: this.target.texture },
      tBloom: { value: this.bloomA.texture },
      uBloomStrength: { value: quality === 'high' ? 0.18 : 0.11 },
      uBlurAmount: { value: 0 },
      uSprayVeil: { value: 0 },
      uRain: { value: 0 },
      uRainTint: { value: new THREE.Color('#cce6f8') },
      uWindPush: { value: 0 },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uResolution: { value: new THREE.Vector2(w, h) },
    };
    this.quadScene = new THREE.Scene();
    this.quadScene.add(new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: true,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: `
        uniform sampler2D tColor;
        uniform sampler2D tBloom;
        uniform float uBloomStrength;
        uniform float uBlurAmount;
        uniform float uSprayVeil;
        uniform float uRain;
        uniform vec3 uRainTint;
        uniform float uWindPush;
        uniform float uTime;
        uniform float uFlash;
        uniform vec2 uResolution;
        varying vec2 vUv;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        // Solid convex refractive teardrop dome + continuous soft wet rivulet trail (no hollow rings/dots)
        vec4 rainDropLayer(vec2 uv, float t) {
          vec2 aspect = vec2(2.4, 1.0);
          vec2 st = uv * aspect;
          float colId = floor(st.x);
          float colRand = hash12(vec2(colId, 13.7));
          st.y += t * (0.28 + colRand * 0.24) + colRand * 7.3;
          vec2 id = floor(st);
          vec2 gv = fract(st) - 0.5;
          float n = hash12(id * 19.3 + vec2(3.1, 7.7));
          if (n < 0.64) return vec4(0.0);

          float w = (gv.y + id.y) * 2.2 + n * 6.28;
          float x = (hash12(id + 4.2) - 0.5) * 0.58 + sin(w) * 0.08;
          float ti = t * 1.4 + n * 6.2831;
          float y = -sin(ti + sin(ti + sin(ti) * 0.45)) * 0.34;

          vec2 d = (gv - vec2(x, y)) / aspect;
          float tearScaleY = d.y > 0.0 ? 0.62 : 1.05;
          vec2 td = vec2(d.x, d.y * tearScaleY);
          float r = mix(0.022, 0.044, fract(n * 17.3));
          float distN = length(td) / r;
          float mask = smoothstep(1.0, 0.15, distN);
          vec2 refr = -(td / max(r, 0.001)) * mask * smoothstep(1.0, 0.0, distN);

          float above = smoothstep(-0.01, 0.03, d.y) * smoothstep(0.45, 0.02, gv.y - y);
          float trailX = smoothstep(r * 0.55, 0.0, abs(d.x));
          float streak = trailX * above * 0.65;
          vec2 trailRefr = vec2(-d.x / max(r, 0.001), 0.0) * streak * 0.35;

          return vec4(refr + trailRefr, mask, streak);
        }

        // Sparse peripheral condensation micro-beads with analytical dome normal (no dFdx/dFdy!)
        vec3 staticMistDrops(vec2 uv, float t) {
          vec2 st = uv * 16.0;
          vec2 id = floor(st);
          st = fract(st) - 0.5;
          float n = hash12(id * 17.31 + 11.7);
          float present = step(0.76, n);
          if (present < 0.5) return vec3(0.0);
          float phase = fract(t * 0.09 + n * 13.7);
          float fade = smoothstep(0.0, 0.16, phase) * smoothstep(1.0, 0.42, phase);
          vec2 jitter = (vec2(hash12(id + 3.1), hash12(id + 9.7)) - 0.5) * 0.52;
          float r = mix(0.11, 0.22, hash12(id + 5.9));
          vec2 d = st - jitter;
          float distN = length(d) / r;
          float mask = smoothstep(1.0, 0.15, distN) * fade;
          vec2 refr = -(d / max(r, 0.001)) * mask * smoothstep(1.0, 0.0, distN);
          return vec3(refr, mask);
        }

        void main() {
          vec2 uv = vUv;
          vec2 centered = uv - 0.5;
          float dist = length(centered);
          vec3 rainSpec = vec3(0.0);

          // Multi-layer organic solid refractive teardrops & smooth wet rivulet streaks
          if (uRain > 0.01) {
            float aspectX = uResolution.x / max(1.0, uResolution.y);
            vec2 ruv = vec2((uv.x - 0.5) * aspectX + 0.5, uv.y);
            float t = uTime * (0.85 + uWindPush * 0.95);
            float centerKeep = mix(0.32, 1.0, smoothstep(0.14, 0.46, dist));

            vec4 r1 = rainDropLayer(ruv * 2.2 + vec2(0.3, 0.7), t * 0.92);
            vec4 r2 = rainDropLayer(ruv * 3.8 + vec2(1.7, -0.4), t * 1.28);
            float rimMask = smoothstep(0.24, 0.62, dist);
            vec3 mist = staticMistDrops(ruv, uTime * 1.05) * rimMask;

            vec2 totalRefr = r1.xy * 1.0 + r2.xy * 0.68 + mist.xy * 0.55;
            float dropMask = clamp(r1.z + r2.z * 0.8 + mist.z * 0.75, 0.0, 1.0);
            float streakMask = clamp(r1.w + r2.w * 0.65, 0.0, 1.0);

            uv += totalRefr * (0.034 * uRain * centerKeep);

            vec3 n3 = normalize(vec3(totalRefr * 1.6, 1.0));
            float glint = pow(max(0.0, dot(n3, normalize(vec3(-0.55, 0.72, 0.42)))), 22.0) * dropMask;
            rainSpec = uRainTint * (glint * 0.55 + streakMask * 0.035) * uRain * centerKeep * (1.0 + uFlash * 1.1);
          }

          // Center stays razor sharp (0..0.32), only peripheral edges receive radial speed blur
          float edgeMask = smoothstep(0.32, 0.72, dist) * uBlurAmount;

          vec3 col = texture2D(tColor, uv).rgb;
          if (edgeMask > 0.002) {
            vec2 dir = centered * edgeMask * 0.042;
            vec3 accum = col;
            accum += texture2D(tColor, uv - dir * 0.4).rgb;
            accum += texture2D(tColor, uv - dir * 0.8).rgb;
            accum += texture2D(tColor, uv - dir * 1.2).rgb;
            col = accum * 0.25;
          }

          col += rainSpec;

          // Selective HDR bloom
          vec3 bloom = texture2D(tBloom, uv).rgb;
          col += bloom * uBloomStrength;

          // Waterfall crossing white spray sheet
          if (uSprayVeil > 0.005) {
            float veil = uSprayVeil * (0.72 + 0.28 * sin(uv.x * 16.0 + uTime * 8.0));
            col = mix(col, vec3(0.85, 0.92, 0.96), clamp(veil, 0.0, 0.86));
          }

          // Very gentle vignette
          col *= mix(1.0, 0.86, smoothstep(0.45, 0.95, dist));

          // Lightning / white-out flash
          col = mix(col, vec3(1.25, 1.28, 1.32), clamp(uFlash, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })));
  }

  _createMainTarget(w, h, quality) {
    const samples = quality === 'high' ? 4 : quality === 'medium' ? 2 : 0;
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      samples,
    });
  }

  applyQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    this.target.dispose();
    this.target = this._createMainTarget(w, h, quality);
    this.brightUniforms.tInput.value = this.target.texture;
    this.uniforms.tColor.value = this.target.texture;
    this.uniforms.uBloomStrength.value = quality === 'high' ? 0.18 : 0.11;
  }

  resize() {
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));
    this.target.setSize(w, h);
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    this.uniforms.uResolution.value.set(w, h);
  }

  render(dt, { speed = 32, reducedMotion = false, sprayVeil = 0, rain = 0, rainTint = '#cce6f8', flash = 0, quality = 'high' }) {
    this.uniforms.uTime.value += dt;
    if (!this.enabled || quality === 'low') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const bw = this.bloomA.width;
    const bh = this.bloomA.height;

    const spdBlur = reducedMotion ? 0 : THREE.MathUtils.clamp((speed - 30) / 48, 0, 1);
    this.uniforms.uBlurAmount.value = spdBlur;
    this.uniforms.uSprayVeil.value = sprayVeil;
    this.uniforms.uRain.value = rain;
    this.uniforms.uRainTint.value.set(rainTint);
    this.uniforms.uWindPush.value = THREE.MathUtils.clamp((speed - 18) / 52, 0, 1);
    this.uniforms.uFlash.value = flash;
    this.uniforms.uBloomStrength.value = quality === 'high' ? 0.18 : 0.11;

    const prevToneMapping = this.renderer.toneMapping;
    const prevColorSpace = this.renderer.outputColorSpace;

    // 1. Render scene to linear HDR MSAA buffer (NO tone mapping yet!)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);

    // 2. Bright pass -> bloomA
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.render(this.brightScene, this.orthoCam);

    // 3. Separable Gaussian blur H (bloomA -> bloomB) and V (bloomB -> bloomA)
    this.blurUniforms.tInput.value = this.bloomA.texture;
    this.blurUniforms.uTexelDir.value.set(1.2 / bw, 0);
    this.renderer.setRenderTarget(this.bloomB);
    this.renderer.render(this.blurScene, this.orthoCam);

    this.blurUniforms.tInput.value = this.bloomB.texture;
    this.blurUniforms.uTexelDir.value.set(0, 1.2 / bh);
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.render(this.blurScene, this.orthoCam);

    // 4. Composite + ACESFilmic tone mapping + sRGB output to screen
    this.renderer.toneMapping = prevToneMapping;
    this.renderer.outputColorSpace = prevColorSpace;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.orthoCam);
  }
}
