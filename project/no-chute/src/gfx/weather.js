// GPU-driven camera-wrapped volumetric weather particle system for NO CHUTE.
// Zero external requests, zero pure red particles, leak-free route switching.
import * as THREE from 'three';

const QUALITY_SCALE = {
  high: 1.0,
  medium: 0.65,
  low: 0.35,
};

function _makeSnowflakeAtlas() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  // Tile (0,0) top-left: soft out-of-focus bokeh flake with subtle 6-lobe feathering
  {
    const cx = 64;
    const cy = 64;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 52);
    g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(238,249,255,0.68)');
    g.addColorStop(0.72, 'rgba(218,240,255,0.22)');
    g.addColorStop(1.0, 'rgba(210,235,255,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 54, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      const lg = ctx.createRadialGradient(0, -22, 1, 0, -22, 22);
      lg.addColorStop(0, 'rgba(255,255,255,0.38)');
      lg.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, -22, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Tile (1,0) top-right: crisp 6-arm dendritic stellar crystal with fine branch needles
  {
    const cx = 192;
    const cy = 64;
    ctx.save();
    ctx.translate(cx, cy);
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
    halo.addColorStop(0, 'rgba(255,255,255,0.65)');
    halo.addColorStop(0.45, 'rgba(225,246,255,0.16)');
    halo.addColorStop(1, 'rgba(225,246,255,0.0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.94)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -48);
      ctx.stroke();

      for (const [yPos, len, lw] of [
        [-17, 13, 2.8],
        [-29, 16, 2.4],
        [-39, 10, 1.9],
      ]) {
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(0, yPos);
        ctx.lineTo(-len * 0.82, yPos - len * 0.56);
        ctx.moveTo(0, yPos);
        ctx.lineTo(len * 0.82, yPos - len * 0.56);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tile (0,1) bottom-left: hexagonal ice plate crystal with faceted radial ribs
  {
    const cx = 64;
    const cy = 192;
    ctx.save();
    ctx.translate(cx, cy);
    const outer = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    outer.addColorStop(0, 'rgba(255,255,255,0.95)');
    outer.addColorStop(0.6, 'rgba(232,248,255,0.68)');
    outer.addColorStop(0.9, 'rgba(218,242,255,0.22)');
    outer.addColorStop(1, 'rgba(218,242,255,0.0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const px = Math.cos(a) * 40;
      const py = Math.sin(a) * 40;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3.0;
    ctx.stroke();

    ctx.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tile (1,1) bottom-right: organic multi-lobe wind-clumped graupel/snow puff
  {
    const cx = 192;
    const cy = 192;
    const lobes = [
      [0, 0, 32, 0.92],
      [-18, -10, 22, 0.72],
      [16, -12, 24, 0.76],
      [-14, 15, 21, 0.68],
      [17, 13, 20, 0.66],
      [2, -21, 18, 0.62],
      [-3, 20, 19, 0.64],
    ];
    for (const [ox, oy, r, a] of lobes) {
      const g = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(235,248,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(220,242,255,0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function _makeHailTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  const glow = ctx.createRadialGradient(32, 32, 2, 32, 32, 29);
  glow.addColorStop(0, 'rgba(255,255,255,0.96)');
  glow.addColorStop(0.45, 'rgba(220,242,255,0.72)');
  glow.addColorStop(1, 'rgba(180,220,245,0.0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fill();

  // Faceted irregular ice core
  ctx.fillStyle = 'rgba(244,252,255,0.96)';
  ctx.beginPath();
  const pts = [
    [32, 10],
    [48, 20],
    [51, 38],
    [39, 53],
    [22, 50],
    [13, 35],
    [17, 18],
  ];
  pts.forEach(([px, py], idx) => {
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fill();

  // Specular glint
  ctx.fillStyle = 'rgba(255,255,255,1.0)';
  ctx.beginPath();
  ctx.ellipse(26, 22, 6, 4, -0.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function _makeSoftMoteTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0.0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.48)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.14)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function _makeSplashTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  const ring = ctx.createRadialGradient(64, 64, 30, 64, 64, 58);
  ring.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  ring.addColorStop(0.45, 'rgba(245,252,255,0.75)');
  ring.addColorStop(0.72, 'rgba(225,244,255,0.28)');
  ring.addColorStop(1.0, 'rgba(225,244,255,0.0)');
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();

  const core = ctx.createRadialGradient(64, 64, 1, 64, 64, 16);
  core.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  core.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(64, 64, 16, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function _wrapScalar(v, s) {
  return ((v % s) + s) % s;
}

export class WeatherSystem {
  constructor(scene, quality = 'high') {
    this.scene = scene;
    this.quality = quality;
    this.group = new THREE.Group();
    this.group.name = 'WeatherSystem';
    this.scene.add(this.group);

    this._snowflakeAtlasTex = _makeSnowflakeAtlas();
    this._hailTex = _makeHailTex();
    this._softMoteTex = _makeSoftMoteTex();
    this._splashTex = _makeSplashTex();

    this.routeId = null;
    this.layers = [];
    this.simTime = 0;
    this._prevCamPos = new THREE.Vector3();
    this._camVel = new THREE.Vector3();
    this._tmpVel = new THREE.Vector3();
    this._initializedCam = false;
  }

  _count(base) {
    const s = QUALITY_SCALE[this.quality] ?? 1.0;
    return Math.max(24, Math.round(base * s));
  }

  _createInstancedQuadGeo(count) {
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    base.dispose();

    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = Math.random();
      seeds[i * 4 + 1] = Math.random();
      seeds[i * 4 + 2] = Math.random();
      seeds[i * 4 + 3] = Math.random();
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    geo.instanceCount = count;
    return geo;
  }

  _clearLayers() {
    for (const l of this.layers) {
      this.group.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mesh.material.dispose();
    }
    this.layers.length = 0;
  }

  _addRainLayer(cfg) {
    const count = this._count(cfg.count);
    const geo = this._createInstancedQuadGeo(count);
    const boxSize = new THREE.Vector3(cfg.box[0], cfg.box[1], cfg.box[2]);
    const baseVel = new THREE.Vector3(cfg.baseVel[0], cfg.baseVel[1], cfg.baseVel[2]);
    const driftOffset = new THREE.Vector3();

    const uniforms = {
      uCamPos: { value: new THREE.Vector3() },
      uCamVel: { value: new THREE.Vector3() },
      uDriftOffset: { value: driftOffset },
      uBoxSize: { value: boxSize },
      uBaseVel: { value: baseVel },
      uCamVelFactor: { value: cfg.camVelFactor ?? 0.38 },
      uWidth: { value: cfg.width },
      uBaseLen: { value: cfg.baseLen },
      uMinLen: { value: cfg.minLen },
      uMaxLen: { value: cfg.maxLen },
      uGust: { value: cfg.gust ?? 2.0 },
      uTime: { value: 0 },
      uMinY: { value: 0 },
      uLightning: { value: 0 },
      uTopColor: { value: new THREE.Color(cfg.topColor) },
      uBottomColor: { value: new THREE.Color(cfg.bottomColor) },
      uOpacity: { value: cfg.opacity },
      uCityGlowHeight: { value: cfg.cityGlowHeight ?? 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aSeed;
        uniform vec3 uCamPos;
        uniform vec3 uCamVel;
        uniform vec3 uDriftOffset;
        uniform vec3 uBoxSize;
        uniform vec3 uBaseVel;
        uniform float uCamVelFactor;
        uniform float uWidth;
        uniform float uBaseLen;
        uniform float uMinLen;
        uniform float uMaxLen;
        uniform float uGust;
        uniform float uTime;
        uniform float uMinY;
        varying vec2 vUv;
        varying float vSeed;
        varying float vFade;
        varying float vWorldY;

        void main() {
          vec3 dropVel = uBaseVel * (0.78 + 0.44 * aSeed.w)
            + vec3(
                sin(uTime * 1.4 + aSeed.w * 19.0) * uGust,
                0.0,
                cos(uTime * 1.1 + aSeed.w * 13.0) * uGust * 0.5
              );

          vec3 p = mod(aSeed.xyz * uBoxSize + uDriftOffset * (0.82 + 0.36 * aSeed.w) - uCamPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldCenter = uCamPos + p;

          vec3 relVel = dropVel - uCamVel * uCamVelFactor;
          float spd = length(relVel);
          vec3 streakDir = spd > 0.001 ? (relVel / spd) : vec3(0.0, -1.0, 0.0);

          vec3 toCam = normalize(cameraPosition - worldCenter);
          vec3 side = cross(streakDir, toCam);
          float sideLen = length(side);
          side = sideLen > 0.001 ? (side / sideLen) : vec3(1.0, 0.0, 0.0);

          float alignFade = smoothstep(0.0, 0.28, sideLen);
          float streakLen = clamp(uBaseLen * (0.65 + 0.72 * aSeed.w) * (0.55 + spd * 0.022), uMinLen, uMaxLen);
          float w = uWidth * (0.72 + 0.56 * aSeed.w) * mix(1.6, 1.0, alignFade);
          float l = mix(w * 2.2, streakLen, alignFade);

          vec3 worldPos = worldCenter + side * (position.x * w) + streakDir * (position.y * l);

          vec3 edge = abs(p) / (uBoxSize * 0.5);
          float boxFade = 1.0 - smoothstep(0.76, 1.0, max(edge.x, max(edge.y, edge.z)));
          float camDist = length(worldCenter - cameraPosition);
          float nearFade = smoothstep(1.4, 3.8, camDist);
          float groundFade = smoothstep(uMinY - 0.3, uMinY + 1.4, worldCenter.y);

          vUv = uv;
          vSeed = aSeed.w;
          vFade = boxFade * nearFade * groundFade;
          vWorldY = worldCenter.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform float uLightning;
        uniform vec3 uTopColor;
        uniform vec3 uBottomColor;
        uniform float uCityGlowHeight;
        varying vec2 vUv;
        varying float vSeed;
        varying float vFade;
        varying float vWorldY;

        void main() {
          float across = exp(-pow((vUv.x - 0.5) * 4.4, 2.0));
          float tail = smoothstep(0.0, 0.80, vUv.y) * smoothstep(1.0, 0.80, vUv.y);
          float head = smoothstep(1.0, 0.89, vUv.y) * smoothstep(0.58, 0.91, vUv.y);
          float shape = across * (tail * 0.65 + head * 0.55);
          float shimmer = 0.84 + 0.26 * sin(vUv.y * 10.0 + vSeed * 28.0);

          float bottomMix = uCityGlowHeight > 1.0 ? (1.0 - smoothstep(10.0, uCityGlowHeight, vWorldY)) : 0.35;
          vec3 col = mix(uTopColor, uBottomColor, clamp(bottomMix * (1.0 - vUv.y * 0.45), 0.0, 1.0));
          col *= (1.0 + head * 0.25 + uLightning * 1.15) * shimmer;

          float alpha = clamp(shape * uOpacity * vFade * (1.0 + uLightning * 0.35), 0.0, 0.92);
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    this.layers.push({ kind: 'rain', mesh, uniforms, boxSize, baseVel, driftOffset });
  }

  _addHailLayer(cfg) {
    const count = this._count(cfg.count);
    const geo = this._createInstancedQuadGeo(count);
    const boxSize = new THREE.Vector3(cfg.box[0], cfg.box[1], cfg.box[2]);
    const baseVel = new THREE.Vector3(cfg.baseVel[0], cfg.baseVel[1], cfg.baseVel[2]);
    const driftOffset = new THREE.Vector3();

    const uniforms = {
      tMap: { value: this._hailTex },
      uCamPos: { value: new THREE.Vector3() },
      uCamVel: { value: new THREE.Vector3() },
      uDriftOffset: { value: driftOffset },
      uBoxSize: { value: boxSize },
      uBaseVel: { value: baseVel },
      uSize: { value: cfg.size },
      uTime: { value: 0 },
      uMinY: { value: 0 },
      uLightning: { value: 0 },
      uOpacity: { value: cfg.opacity },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aSeed;
        uniform vec3 uCamPos;
        uniform vec3 uCamVel;
        uniform vec3 uDriftOffset;
        uniform vec3 uBoxSize;
        uniform vec3 uBaseVel;
        uniform float uSize;
        uniform float uTime;
        uniform float uMinY;
        varying vec2 vUv;
        varying float vFade;

        void main() {
          vec3 p = mod(aSeed.xyz * uBoxSize + uDriftOffset * (0.85 + 0.30 * aSeed.w) - uCamPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldCenter = uCamPos + p;

          vec3 relVel = uBaseVel - uCamVel * 0.35;
          float spd = length(relVel);
          vec3 dir = spd > 0.001 ? (relVel / spd) : vec3(0.0, -1.0, 0.0);

          vec3 toCam = normalize(cameraPosition - worldCenter);
          vec3 side = cross(dir, toCam);
          float sideLen = length(side);
          side = sideLen > 0.001 ? (side / sideLen) : vec3(1.0, 0.0, 0.0);

          float rot = aSeed.w * 6.28318 + uTime * (6.0 + aSeed.w * 8.0);
          float c = cos(rot);
          float s = sin(rot);
          vec2 local = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
          float sc = uSize * (0.65 + 0.72 * aSeed.w);

          vec3 worldPos = worldCenter + side * (local.x * sc) + dir * (local.y * sc * 2.3);

          vec3 edge = abs(p) / (uBoxSize * 0.5);
          float boxFade = 1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)));
          float camDist = length(worldCenter - cameraPosition);
          float nearFade = smoothstep(1.2, 3.2, camDist);
          float groundFade = smoothstep(uMinY - 0.2, uMinY + 1.0, worldCenter.y);

          vUv = uv;
          vFade = boxFade * nearFade * groundFade;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tMap;
        uniform float uOpacity;
        uniform float uLightning;
        varying vec2 vUv;
        varying float vFade;

        void main() {
          vec4 tex = texture2D(tMap, vUv);
          float alpha = tex.a * uOpacity * vFade;
          if (alpha < 0.02) discard;
          vec3 col = tex.rgb * vec3(0.90, 0.96, 1.0) * (1.0 + uLightning * 1.15);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    this.layers.push({ kind: 'hail', mesh, uniforms, boxSize, baseVel, driftOffset });
  }

  _addSplashLayer(cfg) {
    const count = this._count(cfg.count);
    const geo = this._createInstancedQuadGeo(count);
    const patch = cfg.patch ?? 44;

    const uniforms = {
      tMap: { value: this._splashTex },
      uCamPos: { value: new THREE.Vector3() },
      uPatch: { value: patch },
      uSurfaceY: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(cfg.color) },
      uOpacity: { value: cfg.opacity },
      uLightning: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aSeed;
        uniform vec3 uCamPos;
        uniform float uPatch;
        uniform float uSurfaceY;
        uniform float uTime;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          float life = fract(uTime * (2.2 + aSeed.w * 1.8) + aSeed.w * 19.0);
          vec2 relXZ = mod(aSeed.xz * uPatch - uCamPos.xz + uPatch * 0.5, uPatch) - uPatch * 0.5;
          float worldX = uCamPos.x + relXZ.x;
          float worldZ = uCamPos.z + relXZ.y;

          float radius = mix(0.15, 0.85, life) * (0.75 + 0.55 * aSeed.y);
          vec3 worldPos = vec3(worldX + position.x * radius * 2.0, uSurfaceY + 0.08, worldZ + position.y * radius * 2.0);

          float altFade = smoothstep(65.0, 18.0, cameraPosition.y - uSurfaceY);
          float xzDist = length(relXZ);
          float edgeFade = 1.0 - smoothstep(uPatch * 0.32, uPatch * 0.5, xzDist);
          float lifeFade = sin(life * 3.14159265) * (1.0 - life * 0.35);

          vUv = uv;
          vAlpha = altFade * edgeFade * lifeFade;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uLightning;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vec4 tex = texture2D(tMap, vUv);
          float a = tex.a * uOpacity * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * (1.0 + uLightning * 0.9), a);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    this.layers.push({ kind: 'splash', mesh, uniforms });
  }

  _addSnowLayer(cfg) {
    const count = this._count(cfg.count);
    const geo = this._createInstancedQuadGeo(count);
    const boxSize = new THREE.Vector3(cfg.box[0], cfg.box[1], cfg.box[2]);
    const baseVel = new THREE.Vector3(cfg.baseVel[0], cfg.baseVel[1], cfg.baseVel[2]);
    const driftOffset = new THREE.Vector3();

    const uniforms = {
      tAtlas: { value: this._snowflakeAtlasTex },
      uCamPos: { value: new THREE.Vector3() },
      uCamVel: { value: new THREE.Vector3() },
      uDriftOffset: { value: driftOffset },
      uBoxSize: { value: boxSize },
      uBaseVel: { value: baseVel },
      uSize: { value: cfg.size },
      uTurbulence: { value: cfg.turbulence ?? 1.5 },
      uTime: { value: 0 },
      uMinY: { value: 0 },
      uColorA: { value: new THREE.Color(cfg.colorA) },
      uColorB: { value: new THREE.Color(cfg.colorB) },
      uOpacity: { value: cfg.opacity },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aSeed;
        uniform vec3 uCamPos;
        uniform vec3 uCamVel;
        uniform vec3 uDriftOffset;
        uniform vec3 uBoxSize;
        uniform vec3 uBaseVel;
        uniform float uSize;
        uniform float uTurbulence;
        uniform float uTime;
        uniform float uMinY;
        varying vec2 vUv;
        varying float vSeed;
        varying float vFade;
        varying float vSparkle;

        void main() {
          float ph = aSeed.w * 37.0;
          vec3 p = mod(aSeed.xyz * uBoxSize + uDriftOffset * (0.78 + 0.44 * aSeed.w) - uCamPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          p.x += sin(uTime * (0.9 + aSeed.w * 0.7) + ph + p.y * 0.08) * uTurbulence;
          p.z += cos(uTime * (0.75 + aSeed.w * 0.6) + ph * 1.3 + p.y * 0.07) * uTurbulence;
          p.y += sin(uTime * 1.1 + ph * 0.8) * (uTurbulence * 0.35);
          p = mod(p + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldCenter = uCamPos + p;

          float camDist = length(worldCenter - cameraPosition);
          float nearBokeh = 1.0 + (1.0 - smoothstep(1.5, 6.0, camDist)) * 0.65;
          float sc = uSize * (0.58 + 0.90 * aSeed.w) * nearBokeh;

          float rot = aSeed.w * 6.28318 + uTime * ((aSeed.w - 0.5) * 3.4);
          float flutter = 0.58 + 0.42 * abs(cos(uTime * (1.8 + aSeed.w * 2.2) + ph));
          float cr = cos(rot);
          float sr = sin(rot);
          vec2 local = vec2(position.x * flutter, position.y);
          vec2 spun = vec2(local.x * cr - local.y * sr, local.x * sr + local.y * cr);

          // Camera basis for billboard + subtle airspeed streak stretch during fast dives
          vec3 relVel = uBaseVel - uCamVel * 0.35;
          float relSpeed = length(relVel);
          float stretch = clamp(1.0 + max(0.0, relSpeed - 12.0) * 0.045, 1.0, 2.4);

          vec3 toCam = normalize(cameraPosition - worldCenter);
          vec3 worldRight = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
          vec3 worldUp = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));

          vec3 stretchAxis = worldUp;
          if (relSpeed > 0.01 && stretch > 1.02) {
            vec3 proj = relVel - toCam * dot(relVel, toCam);
            float plen = length(proj);
            if (plen > 0.01) {
              stretchAxis = proj / plen;
            }
          }
          vec3 orthoAxis = normalize(cross(stretchAxis, toCam));
          float useStretch = smoothstep(1.02, 1.25, stretch);
          vec3 bx = mix(worldRight, orthoAxis, useStretch);
          vec3 by = mix(worldUp, stretchAxis, useStretch);

          vec3 worldPos = worldCenter + bx * (spun.x * sc) + by * (spun.y * sc * stretch);

          float tile = clamp(floor(aSeed.w * 4.0), 0.0, 3.0);
          float tx = mod(tile, 2.0);
          float ty = floor(tile * 0.5);
          vUv = vec2(tx * 0.5 + uv.x * 0.5, ty * 0.5 + uv.y * 0.5);

          vec3 edge = abs(p) / (uBoxSize * 0.5);
          float boxFade = 1.0 - smoothstep(0.75, 1.0, max(edge.x, max(edge.y, edge.z)));
          float nearFade = smoothstep(1.0, 2.8, camDist);
          float groundFade = smoothstep(uMinY - 0.2, uMinY + 1.2, worldCenter.y);

          vSeed = aSeed.w;
          vFade = boxFade * nearFade * groundFade;
          vSparkle = pow(max(0.0, cos(uTime * (2.6 + aSeed.w * 2.0) + ph)), 10.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tAtlas;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vSeed;
        varying float vFade;
        varying float vSparkle;

        void main() {
          vec4 tex = texture2D(tAtlas, vUv);
          float alpha = tex.a * uOpacity * vFade;
          if (alpha < 0.01) discard;
          vec3 col = mix(uColorA, uColorB, vSeed) + vec3(0.32, 0.38, 0.45) * vSparkle;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    this.layers.push({ kind: 'snow', mesh, uniforms, boxSize, baseVel, driftOffset });
  }

  _addWispLayer(cfg) {
    const count = this._count(cfg.count);
    const geo = this._createInstancedQuadGeo(count);
    const boxSize = new THREE.Vector3(cfg.box[0], cfg.box[1], cfg.box[2]);
    const baseVel = new THREE.Vector3(cfg.baseVel[0], cfg.baseVel[1], cfg.baseVel[2]);
    const driftOffset = new THREE.Vector3();

    const uniforms = {
      tMap: { value: this._softMoteTex },
      uCamPos: { value: new THREE.Vector3() },
      uDriftOffset: { value: driftOffset },
      uBoxSize: { value: boxSize },
      uSizeW: { value: cfg.sizeW },
      uSizeH: { value: cfg.sizeH },
      uTurbulence: { value: cfg.turbulence ?? 1.8 },
      uTime: { value: 0 },
      uMinY: { value: 0 },
      uColor: { value: new THREE.Color(cfg.color) },
      uOpacity: { value: cfg.opacity },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec4 aSeed;
        uniform vec3 uCamPos;
        uniform vec3 uDriftOffset;
        uniform vec3 uBoxSize;
        uniform float uSizeW;
        uniform float uSizeH;
        uniform float uTurbulence;
        uniform float uTime;
        uniform float uMinY;
        varying vec2 vUv;
        varying float vFade;

        void main() {
          float ph = aSeed.w * 29.0;
          vec3 p = mod(aSeed.xyz * uBoxSize + uDriftOffset * (0.72 + 0.56 * aSeed.w) - uCamPos + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          p.x += sin(uTime * (0.55 + aSeed.w * 0.5) + ph) * uTurbulence;
          p.y += cos(uTime * (0.45 + aSeed.w * 0.4) + ph * 1.2) * (uTurbulence * 0.4);
          p.z += sin(uTime * (0.50 + aSeed.w * 0.45) + ph * 0.9) * (uTurbulence * 0.7);
          p = mod(p + uBoxSize * 0.5, uBoxSize) - uBoxSize * 0.5;
          vec3 worldCenter = uCamPos + p;

          float sc = 0.65 + 0.78 * aSeed.w;
          vec3 worldRight = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
          vec3 worldUp = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
          vec3 worldPos = worldCenter + worldRight * (position.x * uSizeW * sc) + worldUp * (position.y * uSizeH * sc);

          vec3 edge = abs(p) / (uBoxSize * 0.5);
          float boxFade = 1.0 - smoothstep(0.72, 1.0, max(edge.x, max(edge.y, edge.z)));
          float camDist = length(worldCenter - cameraPosition);
          float nearFade = smoothstep(1.2, 3.6, camDist);
          float groundFade = smoothstep(uMinY - 0.2, uMinY + 1.0, worldCenter.y);
          float pulse = 0.72 + 0.28 * sin(uTime * 1.4 + ph);

          vUv = uv;
          vFade = boxFade * nearFade * groundFade * pulse;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tMap;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vFade;

        void main() {
          vec4 tex = texture2D(tMap, vUv);
          float alpha = tex.a * uOpacity * vFade;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    this.layers.push({ kind: 'wisp', mesh, uniforms, boxSize, baseVel, driftOffset });
  }

  applyRoute(routeId) {
    this.routeId = routeId;
    this._clearLayers();
    this._initializedCam = false;

    if (routeId === 'storm') {
      this._addRainLayer({
        count: 1600,
        box: [34, 26, 44],
        baseVel: [-5.5, -28.0, 2.5],
        camVelFactor: 0.4,
        width: 0.022,
        baseLen: 1.45,
        minLen: 0.45,
        maxLen: 2.4,
        gust: 3.8,
        topColor: '#b8d7ea',
        bottomColor: '#7ca5bf',
        opacity: 0.4,
        cityGlowHeight: 0,
      });
      this._addRainLayer({
        count: 1800,
        box: [105, 68, 125],
        baseVel: [-6.5, -30.0, 3.0],
        camVelFactor: 0.28,
        width: 0.052,
        baseLen: 3.1,
        minLen: 1.2,
        maxLen: 4.8,
        gust: 4.5,
        topColor: '#a9cbe0',
        bottomColor: '#6f96b0',
        opacity: 0.22,
        cityGlowHeight: 0,
      });
      this._addHailLayer({
        count: 200,
        box: [32, 24, 42],
        baseVel: [-8.5, -34.0, 3.5],
        size: 0.075,
        opacity: 0.6,
      });
      this._addSplashLayer({
        count: 260,
        patch: 44,
        color: '#d8eefc',
        opacity: 0.52,
      });
    } else if (routeId === 'city') {
      this._addRainLayer({
        count: 1200,
        box: [32, 24, 42],
        baseVel: [-1.8, -19.5, 0.8],
        camVelFactor: 0.38,
        width: 0.018,
        baseLen: 1.18,
        minLen: 0.38,
        maxLen: 2.0,
        gust: 1.4,
        topColor: '#9ec4f2',
        bottomColor: '#ffd488',
        opacity: 0.38,
        cityGlowHeight: 240.0,
      });
      this._addRainLayer({
        count: 1300,
        box: [95, 62, 115],
        baseVel: [-2.0, -21.0, 1.0],
        camVelFactor: 0.25,
        width: 0.045,
        baseLen: 2.5,
        minLen: 1.0,
        maxLen: 4.0,
        gust: 1.8,
        topColor: '#7fa8de',
        bottomColor: '#f0bc6b',
        opacity: 0.2,
        cityGlowHeight: 220.0,
      });
      this._addSplashLayer({
        count: 220,
        patch: 42,
        color: '#ffe1a6',
        opacity: 0.46,
      });
    } else if (routeId === 'glacier') {
      this._addSnowLayer({
        count: 950,
        box: [28, 22, 36],
        baseVel: [-2.6, -4.4, 1.2],
        size: 0.17,
        turbulence: 1.45,
        colorA: '#f4fcff',
        colorB: '#cdeeff',
        opacity: 0.86,
      });
      this._addSnowLayer({
        count: 1300,
        box: [88, 62, 108],
        baseVel: [-3.2, -5.0, 1.5],
        size: 0.38,
        turbulence: 2.2,
        colorA: '#e8f8ff',
        colorB: '#b3e1fa',
        opacity: 0.56,
      });
      this._addWispLayer({
        count: 260,
        box: [76, 48, 86],
        baseVel: [-9.5, -1.6, 2.2],
        sizeW: 5.8,
        sizeH: 1.4,
        turbulence: 2.4,
        color: '#dff5ff',
        opacity: 0.2,
      });
    } else if (routeId === 'canyon') {
      this._addWispLayer({
        count: 520,
        box: [46, 34, 56],
        baseVel: [2.4, -0.9, 0.8],
        sizeW: 0.34,
        sizeH: 0.26,
        turbulence: 1.9,
        color: '#f5d3a4',
        opacity: 0.34,
      });
    } else if (routeId === 'sinkhole') {
      this._addWispLayer({
        count: 480,
        box: [40, 32, 48],
        baseVel: [0.5, -1.1, 0.4],
        sizeW: 0.26,
        sizeH: 0.26,
        turbulence: 1.5,
        color: '#e6fbf4',
        opacity: 0.38,
      });
    }
    // fjord: clear sunrise sky (waterfall spray remains in route)
  }

  applyQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    if (this.routeId) {
      this.applyRoute(this.routeId);
    }
  }

  resetCameraVelocity(camPos, pilotVel) {
    if (camPos) this._prevCamPos.copy(camPos);
    if (pilotVel) {
      this._camVel.copy(pilotVel);
      const len = this._camVel.length();
      if (len > 75) this._camVel.multiplyScalar(75 / len);
    } else {
      this._camVel.set(0, 0, 0);
    }
    this._initializedCam = true;
  }

  update(simDt, rawDt, { camera, pilotVel = null, wind = null, groundY = 0, lightning = 0 } = {}) {
    if (!camera || this.layers.length === 0) return;

    this.simTime += simDt;
    const camPos = camera.position;

    if (!this._initializedCam) {
      this.resetCameraVelocity(camPos, pilotVel);
    } else if (rawDt > 0.0005) {
      this._tmpVel.subVectors(camPos, this._prevCamPos).divideScalar(rawDt);
      const spd = this._tmpVel.length();
      if (spd > 95) {
        if (pilotVel) this._tmpVel.copy(pilotVel);
        else this._tmpVel.multiplyScalar(95 / spd);
      }
      const lerpAmt = Math.min(1, rawDt * 8.5);
      this._camVel.lerp(this._tmpVel, lerpAmt);
      this._prevCamPos.copy(camPos);
    }

    const wx = wind?.x || 0;
    const wy = wind?.y || 0;
    const wz = wind?.z || 0;

    for (const l of this.layers) {
      const u = l.uniforms;
      u.uCamPos.value.copy(camPos);
      u.uTime.value = this.simTime;
      if (u.uCamVel) u.uCamVel.value.copy(this._camVel);
      if (u.uMinY) u.uMinY.value = groundY;
      if (u.uLightning) u.uLightning.value = lightning;

      if (l.kind === 'splash') {
        u.uSurfaceY.value = groundY;
      } else if (l.driftOffset && l.boxSize && l.baseVel) {
        l.driftOffset.x = _wrapScalar(l.driftOffset.x + (l.baseVel.x + wx) * simDt, l.boxSize.x);
        l.driftOffset.y = _wrapScalar(l.driftOffset.y + (l.baseVel.y + wy) * simDt, l.boxSize.y);
        l.driftOffset.z = _wrapScalar(l.driftOffset.z + (l.baseVel.z + wz) * simDt, l.boxSize.z);
      }
    }
  }

  dispose() {
    this._clearLayers();
    this._snowflakeAtlasTex.dispose();
    this._hailTex.dispose();
    this._softMoteTex.dispose();
    this._splashTex.dispose();
    this.scene.remove(this.group);
  }
}
