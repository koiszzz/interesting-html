// 5-density instanced meadow grass field (matching Page 12):
// - Individual blades bend in breeze, under the opening canopy, under heels (footprints),
//   and ripple in TWO twin-propeller wind bands when the pickup aircraft returns!
import * as THREE from 'three';

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createMeadowGrass(centerX, centerY, centerZ, radius = 95, quality = 'high') {
  const count = quality === 'high' ? 9000 : quality === 'medium' ? 4500 : 1800;

  // Tapered curved grass blade geometry
  const bladeGeo = new THREE.PlaneGeometry(0.11, 0.52, 1, 2);
  bladeGeo.translate(0, 0.26, 0);
  const posAttr = bladeGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    if (y > 0.45) posAttr.setX(i, posAttr.getX(i) * 0.14);
    else if (y > 0.2) posAttr.setX(i, posAttr.getX(i) * 0.65);
  }
  bladeGeo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uCanopyPos: { value: new THREE.Vector3(0, -999, 0) },
    uPropPos: { value: new THREE.Vector3(0, -999, 0) },
    uPropActive: { value: 0 },
    uFootPos: { value: new THREE.Vector3(0, -999, 0) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime;
      uniform vec3 uCanopyPos;
      uniform vec3 uPropPos;
      uniform float uPropActive;
      uniform vec3 uFootPos;
      varying float vH;
      varying float vTint;

      void main() {
        vec4 worldInst = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 p = position;
        vH = clamp(p.y / 0.52, 0.0, 1.0);
        float phase = worldInst.x * 0.37 + worldInst.z * 0.29;
        vTint = fract(sin(dot(worldInst.xz, vec2(12.9898, 78.233))) * 43758.5453);

        // Ambient breeze
        float sway = sin(uTime * 2.1 + phase) * 0.12 * vH * vH;
        p.x += sway;
        p.z += cos(uTime * 1.7 + phase * 1.1) * 0.08 * vH * vH;

        // Canopy radial downwash bend
        vec2 cDiff = worldInst.xz - uCanopyPos.xz;
        float cDist = length(cDiff);
        float cAlt = max(0.0, uCanopyPos.y - worldInst.y);
        if (cDist < 12.0 && cAlt < 18.0) {
          float push = (1.0 - cDist / 12.0) * (1.0 - cAlt / 18.0) * 0.52 * vH;
          vec2 dir = cDist > 0.01 ? cDiff / cDist : vec2(1.0, 0.0);
          p.x += dir.x * push;
          p.z += dir.y * push;
          p.y *= (1.0 - push * 0.55);
        }

        // Heel / footprint depression
        float fDist = length(worldInst.xz - uFootPos.xz);
        if (fDist < 1.2) {
          p.y *= mix(0.22, 1.0, fDist / 1.2);
        }

        // Twin propeller wind bands sweeping across the meadow
        if (uPropActive > 0.01) {
          float bandL = exp(-pow(worldInst.x - (uPropPos.x - 3.2), 2.0) / 14.0);
          float bandR = exp(-pow(worldInst.x - (uPropPos.x + 3.2), 2.0) / 14.0);
          float along = exp(-pow(worldInst.z - uPropPos.z, 2.0) / 220.0);
          float gust = (bandL + bandR) * along * uPropActive;
          p.z += gust * 0.62 * vH;
          p.y *= (1.0 - gust * 0.45);
        }

        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vH;
      varying float vTint;
      void main() {
        vec3 baseCol = mix(vec3(0.20, 0.27, 0.09), vec3(0.27, 0.34, 0.11), vTint);
        vec3 tipCol = mix(vec3(0.49, 0.56, 0.18), vec3(0.62, 0.58, 0.22), vTint);
        vec3 col = mix(baseCol, tipCol, vH);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(bladeGeo, mat, count);
  const dummy = new THREE.Object3D();

  // 5 radial density tiers (densest at boot height near center, sparser outward)
  for (let i = 0; i < count; i++) {
    const r0 = hash1(i * 1.13 + 0.7);
    const tier = r0 < 0.36 ? 0.16 : r0 < 0.62 ? 0.34 : r0 < 0.80 ? 0.56 : r0 < 0.92 ? 0.78 : 1.0;
    const rad = Math.sqrt(hash1(i * 2.31 + 1.9)) * radius * tier;
    const ang = hash1(i * 3.71 + 4.2) * Math.PI * 2;
    const x = centerX + Math.cos(ang) * rad;
    const z = centerZ + Math.sin(ang) * rad;
    const hScale = (0.65 + hash1(i * 5.17) * 0.85) * (tier > 0.6 ? 1.35 : 1.0);

    dummy.position.set(x, centerY - 0.02, z);
    dummy.rotation.set(0, hash1(i * 7.13) * Math.PI, (hash1(i * 4.41) - 0.5) * 0.18);
    dummy.scale.set(tier > 0.6 ? 1.8 : 1.0, hScale, 1.0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    uniforms,
    update(dt, canopyPos, propPos, propActive, footPos) {
      uniforms.uTime.value += dt;
      if (canopyPos) uniforms.uCanopyPos.value.copy(canopyPos);
      if (propPos) uniforms.uPropPos.value.copy(propPos);
      uniforms.uPropActive.value = propActive ? 1.0 : 0.0;
      if (footPos) uniforms.uFootPos.value.copy(footPos);
    },
    dispose() {
      bladeGeo.dispose();
      mat.dispose();
    },
  };
}
