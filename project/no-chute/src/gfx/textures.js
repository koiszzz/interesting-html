// Cached high-res procedural PBR canvas textures & paired bump maps (512px+, zero external requests).
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Tileable rock albedo + paired grayscale bump map
function buildRockPair(baseHex, strataHex, mossHex, crackHex = '#1b1a17', repeat = 3, size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Broad painterly rock masses wrapped across tile edges
  for (let i = 0; i < 620; i++) {
    const x = hash2(i, 1.7) * size;
    const y = hash2(i, 4.3) * size;
    const w = (30 + hash2(i, 6.1) * 96) * (size / 512);
    const h = (14 + hash2(i, 8.9) * 44) * (size / 512);
    const ang = (hash2(i, 9.7) - 0.5) * 0.4;
    const alt = hash2(i, 2.5) > 0.46;
    ctx.fillStyle = alt ? strataHex : baseHex;
    ctx.globalAlpha = 0.14 + hash2(i, 3.1) * 0.24;
    bctx.fillStyle = alt ? '#a8a8a8' : '#5e5e5e';
    bctx.globalAlpha = 0.18;
    for (const ox of [-size, 0, size]) {
      if (x + ox < -w || x + ox > size + w) continue;
      ctx.beginPath();
      ctx.ellipse(x + ox, y, w * 0.5, h * 0.5, ang, 0, Math.PI * 2);
      ctx.fill();
      bctx.beginPath();
      bctx.ellipse(x + ox, y, w * 0.5, h * 0.5, ang, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  // Subtle fractured rock joints & crevices
  ctx.strokeStyle = crackHex;
  bctx.strokeStyle = '#1f1f1f';
  for (let i = 0; i < 68; i++) {
    const x = hash2(i, 4.1) * size;
    const y0 = hash2(i, 9.2) * size;
    const dx = (hash2(i, 7.3) - 0.5) * 28;
    const dy = 42 + hash2(i, 5.1) * 96;
    const lw = 1.2 + hash2(i, 2.7) * 2.4;
    ctx.globalAlpha = 0.16 + hash2(i, 1.3) * 0.14;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + dx, y0 + dy);
    ctx.stroke();

    bctx.globalAlpha = 0.36;
    bctx.lineWidth = lw * 1.4;
    bctx.beginPath();
    bctx.moveTo(x, y0);
    bctx.lineTo(x + dx, y0 + dy);
    bctx.stroke();
  }

  if (mossHex) {
    ctx.fillStyle = mossHex;
    for (let i = 0; i < 95; i++) {
      const mx = hash2(i, 3.3) * size;
      const my = hash2(i, 8.8) * size;
      const mw = 24 + hash2(i, 1.9) * 52;
      const mh = 8 + hash2(i, 6.4) * 18;
      ctx.globalAlpha = 0.16 + hash2(i, 12.1) * 0.28;
      ctx.beginPath();
      ctx.ellipse(mx, my, mw, mh, (hash2(i, 5.5) - 0.5) * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fine mineral grain speckles
  for (let i = 0; i < 1800; i++) {
    const gx = hash2(i, 14.1) * size;
    const gy = hash2(i, 19.3) * size;
    const s = 1 + hash2(i, 22.7) * 2.4;
    ctx.fillStyle = hash2(i, 25.1) > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(15,15,12,0.10)';
    ctx.globalAlpha = 1;
    ctx.fillRect(gx, gy, s, s);
    bctx.fillStyle = hash2(i, 25.1) > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    bctx.fillRect(gx, gy, s, s);
  }

  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;
  return {
    map: finalizeTex(c, repeat, repeat, true),
    bump: finalizeTex(b, repeat, repeat, false),
  };
}

function buildIcePair() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');

  // Seamless periodic base cerulean gradient
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, '#1e6e9e');
  g.addColorStop(0.5, '#3b9cd0');
  g.addColorStop(1, '#1e6e9e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Broad vertical/diagonal crystal facets
  for (let i = 0; i < 160; i++) {
    const x = hash2(i, 1.3) * size;
    const y = hash2(i, 2.7) * size;
    const w = 26 + hash2(i, 4.1) * 78;
    const h = 48 + hash2(i, 5.9) * 140;
    const bright = hash2(i, 7.2) > 0.5;
    ctx.fillStyle = bright ? 'rgba(130, 218, 250, 0.20)' : 'rgba(10, 56, 92, 0.24)';
    bctx.fillStyle = bright ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.22)';
    for (const oy of [-size, 0, size]) {
      ctx.beginPath();
      ctx.ellipse(x, y + oy, w * 0.5, h * 0.5, (hash2(i, 9.1) - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
      bctx.beginPath();
      bctx.ellipse(x, y + oy, w * 0.5, h * 0.5, (hash2(i, 9.1) - 0.5) * 0.5, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  // Crisp frost veins & deep cobalt fissures
  for (let i = 0; i < 75; i++) {
    const isFrost = i % 3 === 0;
    ctx.strokeStyle = isFrost ? 'rgba(232, 248, 255, 0.45)' : 'rgba(8, 48, 82, 0.34)';
    ctx.lineWidth = 1.4 + hash2(i, 1.4) * 3.0;
    bctx.strokeStyle = isFrost ? 'rgba(245,245,245,0.4)' : 'rgba(20,20,20,0.45)';
    bctx.lineWidth = ctx.lineWidth * 1.2;
    const x0 = hash2(i, 2.2) * size;
    const y0 = hash2(i, 3.8) * size;
    const dx = (hash2(i, 6.3) - 0.5) * 90;
    const dy = 70 + hash2(i, 7.9) * 140;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + dx, y0 + dy);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(x0, y0);
    bctx.lineTo(x0 + dx, y0 + dy);
    bctx.stroke();
  }
  return {
    map: finalizeTex(c, 1, 1, true),
    bump: finalizeTex(b, 1, 1, false),
  };
}

function buildDesertFloorPair() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');
  ctx.fillStyle = '#bc7346';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Wind-rippled sandbands & dry silt patches
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 3.1) * size;
    const y = hash2(i, 6.7) * size;
    const rx = 24 + hash2(i, 1.9) * 74;
    const ry = 8 + hash2(i, 8.2) * 20;
    const light = hash2(i, 4.4) > 0.48;
    ctx.fillStyle = light ? 'rgba(222, 162, 112, 0.22)' : 'rgba(128, 66, 36, 0.22)';
    bctx.fillStyle = light ? 'rgba(185,185,185,0.2)' : 'rgba(70,70,70,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.08, 0, Math.PI * 2);
    ctx.fill();
    bctx.beginPath();
    bctx.ellipse(x, y, rx, ry, 0.08, 0, Math.PI * 2);
    bctx.fill();
  }
  // Scattered canyon gravel & pebbles
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 11.1) * size;
    const y = hash2(i, 13.7) * size;
    const s = 1.5 + hash2(i, 5.2) * 3.2;
    ctx.fillStyle = hash2(i, 9.5) > 0.55 ? '#8f5230' : '#d89b6e';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = '#c8c8c8';
    bctx.globalAlpha = 0.4;
    bctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;
  return {
    map: finalizeTex(c, 8, 36, true),
    bump: finalizeTex(b, 8, 36, false),
  };
}

function buildSnowBasinPair() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');
  ctx.fillStyle = '#dceef7';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Wind-sculpted sastrugi snowdrifts & cool ice-blue troughs
  for (let i = 0; i < 360; i++) {
    const x = hash2(i, 2.3) * size;
    const y = hash2(i, 5.9) * size;
    const rx = 28 + hash2(i, 7.1) * 90;
    const ry = 10 + hash2(i, 3.8) * 26;
    const crest = hash2(i, 1.6) > 0.46;
    ctx.fillStyle = crest ? 'rgba(248, 253, 255, 0.35)' : 'rgba(130, 184, 218, 0.24)';
    bctx.fillStyle = crest ? 'rgba(220,220,220,0.28)' : 'rgba(65,65,65,0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -0.18, 0, Math.PI * 2);
    ctx.fill();
    bctx.beginPath();
    bctx.ellipse(x, y, rx, ry, -0.18, 0, Math.PI * 2);
    bctx.fill();
  }
  // Exposed blue ice scuff patches & sparkling snow grain
  for (let i = 0; i < 1600; i++) {
    const x = hash2(i, 8.1) * size;
    const y = hash2(i, 9.7) * size;
    ctx.fillStyle = hash2(i, 6.2) > 0.5 ? 'rgba(255,255,255,0.45)' : 'rgba(165,212,235,0.35)';
    ctx.fillRect(x, y, 2, 2);
  }
  return {
    map: finalizeTex(c, 8, 32, true),
    bump: finalizeTex(b, 8, 32, false),
  };
}

function buildOceanWavePair() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');

  ctx.fillStyle = '#183244';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Rolling storm swells + dark troughs
  for (let i = 0; i < 380; i++) {
    const x = hash2(i, 1.1) * size;
    const y = hash2(i, 4.9) * size;
    const w = 44 + hash2(i, 2.7) * 120;
    const h = 10 + hash2(i, 8.1) * 26;
    const isCrest = hash2(i, 6.3) > 0.45;
    ctx.fillStyle = isCrest ? 'rgba(54, 98, 122, 0.30)' : 'rgba(10, 22, 34, 0.38)';
    bctx.fillStyle = isCrest ? 'rgba(225,225,225,0.28)' : 'rgba(30,30,30,0.28)';
    for (const ox of [-size, 0, size]) {
      ctx.beginPath();
      ctx.ellipse(x + ox, y, w * 0.5, h * 0.5, 0.14, 0, Math.PI * 2);
      ctx.fill();
      bctx.beginPath();
      bctx.ellipse(x + ox, y, w * 0.5, h * 0.5, 0.14, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  // Wind-blown whitecap foam streaks
  for (let i = 0; i < 85; i++) {
    const x = hash2(i, 12.1) * size;
    const y = hash2(i, 15.7) * size;
    const len = 18 + hash2(i, 3.3) * 52;
    ctx.strokeStyle = 'rgba(210, 232, 242, 0.32)';
    ctx.lineWidth = 1.6 + hash2(i, 7.7) * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + len * 0.14);
    ctx.stroke();
  }
  return {
    map: finalizeTex(c, 22, 22, true),
    bump: finalizeTex(b, 22, 22, false),
  };
}

function buildJungleFloorTex() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#264d2b';
  ctx.fillRect(0, 0, size, size);
  // Dense layered rainforest canopy mounds & sunlit emerald crowns
  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 2.1) * size;
    const y = hash2(i, 7.3) * size;
    const r = 10 + hash2(i, 4.7) * 32;
    const t = hash2(i, 9.1);
    ctx.fillStyle = t > 0.72 ? '#4d823b' : t > 0.42 ? '#316332' : '#1b381f';
    ctx.globalAlpha = 0.45 + t * 0.35;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return finalizeTex(c, 9, 9, true);
}

function buildGrassGroundPair() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const b = makeCanvas(size, size);
  const bctx = b.getContext('2d');
  ctx.fillStyle = '#4e6b31';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Broad sunlit/shaded pasture patches
  for (let i = 0; i < 240; i++) {
    const x = hash2(i, 1.5) * size;
    const y = hash2(i, 5.2) * size;
    const rx = 24 + hash2(i, 3.3) * 68;
    const ry = 18 + hash2(i, 8.1) * 48;
    const l = hash2(i, 6.4);
    ctx.fillStyle = l > 0.6 ? 'rgba(128,154,64,0.22)' : 'rgba(54,78,34,0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, hash2(i, 2.9) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grass tufts & occasional tiny alpine wildflowers (white/gold — zero pure red!)
  for (let i = 0; i < 3200; i++) {
    const x = hash2(i, 1.1) * size;
    const y = hash2(i, 3.7) * size;
    const l = hash2(i, 7.2);
    ctx.fillStyle = l > 0.992 ? '#f5eedc' : l > 0.985 ? '#e8c456' : l > 0.65 ? '#7a9440' : l > 0.35 ? '#5e7934' : '#3d5324';
    ctx.fillRect(x, y, 2 + l * 3, 3 + l * 4);
    bctx.fillStyle = l > 0.5 ? 'rgba(210,210,210,0.35)' : 'rgba(55,55,55,0.35)';
    bctx.fillRect(x, y, 2, 4);
  }
  return {
    map: finalizeTex(c, 16, 18, true),
    bump: finalizeTex(b, 16, 18, false),
  };
}

function buildMountainRidgeTex() {
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  // Base vertical albedo gradient: darker misty valley -> textured alpine rock -> lighter ridge crest
  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0.0, '#6a757e');
  g.addColorStop(0.45, '#8c949c');
  g.addColorStop(0.78, '#b4bcc2');
  g.addColorStop(1.0, '#e6eef2');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Diagonal rock ridge striations & shadow gullies
  for (let i = 0; i < 280; i++) {
    const x = hash2(i, 2.3) * size;
    const y = hash2(i, 7.1) * size;
    const w = 16 + hash2(i, 4.9) * 44;
    const h = 42 + hash2(i, 1.8) * 120;
    const light = hash2(i, 8.3) > 0.48;
    ctx.fillStyle = light ? 'rgba(240,244,248,0.16)' : 'rgba(28,34,42,0.20)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x - w * 0.4, y + h);
    ctx.closePath();
    ctx.fill();
  }
  return finalizeTex(c, 8, 1, true);
}

function buildWetRoadTex() {
  const w = 512;
  const h = 1024;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  // Dark rain-slick asphalt base
  ctx.fillStyle = '#182130';
  ctx.fillRect(0, 0, w, h);

  // Raised concrete sidewalks along far edges
  ctx.fillStyle = '#2d3646';
  ctx.fillRect(0, 0, 56, h);
  ctx.fillRect(w - 56, 0, 56, h);
  ctx.fillStyle = '#3f4b5e';
  ctx.fillRect(54, 0, 5, h);
  ctx.fillRect(w - 59, 0, 5, h);

  // Fine wet asphalt streak sheen & puddles
  for (let i = 0; i < 1100; i++) {
    const x = 60 + hash2(i, 4.4) * (w - 120);
    const y = hash2(i, 1.8) * h;
    ctx.fillStyle = hash2(i, 6.9) > 0.5 ? 'rgba(130,175,235,0.09)' : 'rgba(4,8,16,0.20)';
    ctx.fillRect(x, y, 2 + hash2(i, 3.1) * 5, 18 + hash2(i, 7.3) * 44);
  }
  // Subtle warm/cyan rain reflections near lanes
  for (let i = 0; i < 42; i++) {
    const x = 70 + hash2(i, 11.4) * (w - 140);
    const y = hash2(i, 13.8) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,196,105,0.08)' : 'rgba(105,190,255,0.08)';
    ctx.beginPath();
    ctx.ellipse(x, y, 14 + hash2(i, 2.2) * 18, 48 + hash2(i, 5.5) * 60, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp double-amber center median lines (narrow & photoreal!)
  ctx.fillStyle = '#ebb247';
  ctx.fillRect(w / 2 - 7, 0, 4, h);
  ctx.fillRect(w / 2 + 3, 0, 4, h);

  // 6-lane crisp dashed white dividers
  ctx.fillStyle = 'rgba(225, 236, 250, 0.85)';
  const lanes = [122, 188, w - 188, w - 122];
  for (let y = 0; y < h; y += 96) {
    for (const lx of lanes) {
      ctx.fillRect(lx - 2, y + 14, 4, 42);
    }
  }

  // Periodic crisp zebra crosswalk bars
  ctx.fillStyle = 'rgba(220, 232, 248, 0.72)';
  for (let x = 70; x < w - 70; x += 26) {
    ctx.fillRect(x, 42, 14, 52);
  }

  return finalizeTex(c, 1, 20, true);
}

function buildWindowFacadeTex(tintHex, litColors) {
  const c = makeCanvas(256, 512);
  const ctx = c.getContext('2d');
  ctx.fillStyle = tintHex;
  ctx.fillRect(0, 0, 256, 512);

  const cols = 12;
  const rows = 28;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const h = hash2(col * 3.1 + 1, r * 1.7 + 5);
      if (h > 0.56) {
        const pick = Math.floor(hash2(col, r * 9.7) * litColors.length);
        ctx.fillStyle = litColors[pick];
        ctx.globalAlpha = 0.65 + hash2(r, col) * 0.35;
        ctx.fillRect(col * cw + 3, r * rh + 4, cw - 6, rh - 7);
      } else {
        ctx.fillStyle = '#0c1626';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(col * cw + 3, r * rh + 4, cw - 6, rh - 7);
      }
    }
  }
  ctx.globalAlpha = 1;
  return finalizeTex(c, 1, 2, true);
}

function buildHazardTex() {
  const c = makeCanvas(512, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e6af2e';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#1b1e20';
  for (let x = -64; x < 580; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x - 10, 64);
    ctx.lineTo(x - 34, 64);
    ctx.closePath();
    ctx.fill();
  }
  return finalizeTex(c, 1, 1, true);
}

function buildCarrierDeckTex() {
  const c = makeCanvas(512, 1024);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#333e48';
  ctx.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = hash2(i, 2.2) > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(hash2(i, 5.1) * 512, hash2(i, 9.4) * 1024, 18, 56);
  }
  ctx.strokeStyle = '#f2ede2';
  ctx.lineWidth = 8;
  ctx.setLineDash([42, 32]);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 1024);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#eab840';
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 8, 464, 1008);
  return finalizeTex(c, 1, 1, true);
}

function buildSoftCloudTex() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 58, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(246,244,240,0.58)');
  g.addColorStop(0.75, 'rgba(220,228,238,0.18)');
  g.addColorStop(1, 'rgba(220,228,238,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCitySkylineRingTex() {
  const w = 1024;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Subtle nocturnal indigo horizon glow band at base
  const haze = ctx.createLinearGradient(0, h, 0, 0);
  haze.addColorStop(0.0, 'rgba(30, 44, 72, 0.96)');
  haze.addColorStop(0.42, 'rgba(20, 32, 54, 0.85)');
  haze.addColorStop(1.0, 'rgba(12, 20, 36, 0.0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Distant skyscraper silhouette towers + sparse warm/cool window bands
  let x = 0;
  let i = 0;
  while (x < w) {
    const bw = 16 + Math.floor(hash2(i, 1.3) * 34);
    const bh = 42 + Math.floor(hash2(i, 4.7) * 168);
    ctx.fillStyle = i % 2 === 0 ? '#0f1829' : '#131e33';
    ctx.fillRect(x, h - bh, bw, bh);
    // Faint horizontal lit office suites
    for (let y = h - bh + 10; y < h - 8; y += 9) {
      if (hash2(i * 3.1, y * 0.2) > 0.62) {
        ctx.fillStyle = hash2(y, i) > 0.4 ? 'rgba(255, 212, 134, 0.45)' : 'rgba(154, 212, 255, 0.35)';
        const wx = x + 3 + Math.floor(hash2(y, i * 2) * 4);
        ctx.fillRect(wx, y, Math.max(4, bw - 8), 2.5);
      }
    }
    x += bw - 2 + Math.floor(hash2(i, 8.1) * 6);
    i += 1;
  }
  return finalizeTex(c, 6, 1, true);
}

function buildStormHorizonCloudsTex() {
  const w = 1024;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0.0, '#1a2c38');
  g.addColorStop(0.35, '#2b4150');
  g.addColorStop(0.75, '#3b5364');
  g.addColorStop(1.0, '#223340');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Churning dark storm cloud banks wrapped smoothly across tile seam
  for (let i = 0; i < 140; i++) {
    const cx = hash2(i, 2.2) * w;
    const cy = 24 + hash2(i, 5.7) * (h - 48);
    const rx = 56 + hash2(i, 8.1) * 110;
    const ry = 22 + hash2(i, 3.4) * 44;
    const light = hash2(i, 7.3) > 0.55;
    ctx.fillStyle = light ? 'rgba(104, 138, 158, 0.24)' : 'rgba(14, 24, 34, 0.32)';
    for (const ox of [-w, 0, w]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeTex(c, 4, 1, true);
}

export function createTextureCache() {
  const fjordR = buildRockPair('#8e8a7a', '#64685e', '#58743e', '#1a1b18', 1);
  const sandR = buildRockPair('#c9794b', '#99502d', null, '#4a2312', 1);
  const limeR = buildRockPair('#78856f', '#515c4a', '#3d7646', '#1e241b', 1);
  const ice = buildIcePair();
  const desert = buildDesertFloorPair();
  const snow = buildSnowBasinPair();
  const ocean = buildOceanWavePair();
  const meadow = buildGrassGroundPair();

  return {
    fjordRock: fjordR.map,
    fjordRockBump: fjordR.bump,
    sandstone: sandR.map,
    sandstoneBump: sandR.bump,
    limestone: limeR.map,
    limestoneBump: limeR.bump,
    blueIce: ice.map,
    blueIceBump: ice.bump,
    desertFloor: desert.map,
    desertFloorBump: desert.bump,
    snowBasin: snow.map,
    snowBasinBump: snow.bump,
    oceanWaves: ocean.map,
    oceanBump: ocean.bump,
    jungleFloor: buildJungleFloorTex(),
    meadow: meadow.map,
    meadowBump: meadow.bump,
    mountainRidge: buildMountainRidgeTex(),
    hazard: buildHazardTex(),
    cityTowerA: buildWindowFacadeTex('#16243a', ['#ffd48c', '#a8d9ff', '#eef2f7', '#ffe5b0']),
    cityTowerB: buildWindowFacadeTex('#1a2b45', ['#85e8f5', '#ffcf85', '#cfe8ff']),
    carrierDeck: buildCarrierDeckTex(),
    wetRoad: buildWetRoadTex(),
    softCloud: buildSoftCloudTex(),
    citySkyline: buildCitySkylineRingTex(),
    stormHorizon: buildStormHorizonCloudsTex(),
  };
}
