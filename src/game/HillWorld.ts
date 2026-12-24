import * as THREE from "three";
import { mulberry32, makeCloudTexture, makeRod } from "./procedural";
import {
  DROPS,
  LANDING_PADS,
  RAMPS,
  STAIRS,
  TRACK_LENGTH,
  halfWidthAt,
  pathFrameAt,
  pitchAt,
  roadHeight,
} from "./track";

const rand = mulberry32(20240607);

// scratch objects for build-time matrix composition
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _c = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();

// ── procedural textures ─────────────────────────────────────────────────────
function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, clamp = false, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, dark: string, light: string, aMax = 0.2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() > 0.5 ? dark : light;
    ctx.globalAlpha = 0.04 + r() * aMax;
    const s = 1 + r() * 2.4;
    ctx.fillRect(r() * w, r() * h, s, s);
  }
  ctx.globalAlpha = 1;
}

/** Fan-pattern cobblestone setts of the alley (tile = full width × 5 m). */
function makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  return c;
}

function texFromCanvas(c: HTMLCanvasElement, srgb = true, clamp = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** Sobel height→normal conversion for true stone relief under the sun. */
function heightToNormal(height: HTMLCanvasElement, strength = 2.2) {
  const w = height.width, h = height.height;
  const src = height.getContext("2d")!.getImageData(0, 0, w, h).data;
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const ctx = out.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const hv = (x: number, y: number) => {
    const xx = ((x % w) + w) % w, yy = ((y % h) + h) % h;
    return src[(yy * w + xx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = (hv(x - 1, y - 1) + 2 * hv(x - 1, y) + hv(x - 1, y + 1))
               - (hv(x + 1, y - 1) + 2 * hv(x + 1, y) + hv(x + 1, y + 1));
      const gy = (hv(x - 1, y - 1) + 2 * hv(x, y - 1) + hv(x + 1, y - 1))
               - (hv(x - 1, y + 1) + 2 * hv(x, y + 1) + hv(x + 1, y + 1));
      let nx = gx * strength, ny = -gy * strength, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return texFromCanvas(out, false);
}

function makeCobbleTextures() {
  const r = mulberry32(1207);
  const slabs = 8; // 8×8 slabs per tile (tile = road width × 5 m ⇒ ~0.55 m slabs)
  const slabPx = 1024 / slabs;
  const mapCanvas = makeCanvas(1024, 1024, (ctx) => {
    ctx.fillStyle = "#66605a";
    ctx.fillRect(0, 0, 1024, 1024);
    for (let sy = 0; sy < slabs; sy++) {
      const off = sy % 2 ? slabPx / 2 : 0; // running bond — no straight grid lines
      for (let sx = -1; sx <= slabs; sx++) {
        const x0 = sx * slabPx + off;
        const v = 90 + Math.floor(r() * 52);
        const warm = Math.floor(r() * 12 - 4);
        const cool = Math.floor(r() * 8);
        const fill = `rgb(${v + warm},${v + Math.floor(warm / 2)},${v - 10 + cool})`;
        for (const wx of [x0, x0 - 1024, x0 + 1024]) {
          ctx.fillStyle = fill;
          ctx.fillRect(wx + 2, sy * slabPx + 2, slabPx - 4, slabPx - 4);
        }
        // worn mottling + mineral veins (main copy only)
        for (let i = 0; i < 20; i++) {
          ctx.fillStyle = r() > 0.5 ? "rgba(52,48,42,0.10)" : "rgba(216,208,188,0.08)";
          ctx.beginPath();
          ctx.ellipse(x0 + r() * slabPx, sy * slabPx + r() * slabPx, 5 + r() * 24, 4 + r() * 15, r() * 3, 0, 7);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(228,220,200,0.09)";
        ctx.lineWidth = 1.2;
        if (r() > 0.5) {
          ctx.beginPath();
          let x = x0 + r() * slabPx, y = sy * slabPx + r() * slabPx * 0.3;
          ctx.moveTo(x, y);
          for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 38; y += r() * 24; ctx.lineTo(x, y); }
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(235,228,210,0.10)";
        ctx.fillRect(x0 + 2, sy * slabPx + 2, slabPx - 4, 2.5);
        ctx.fillStyle = "rgba(32,30,26,0.13)";
        ctx.fillRect(x0 + 2, sy * slabPx + slabPx - 5, slabPx - 4, 2.5);
      }
      // horizontal joint for this row + one vertical joint segment
      ctx.strokeStyle = "rgba(44,41,36,0.72)";
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(0, sy * slabPx); ctx.lineTo(1024, sy * slabPx); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, 1024); ctx.lineTo(1024, 1024); ctx.stroke();
    speckle(ctx, r, 1024, 1024, 30000, "#474138", "#cdc2a8", 0.12);
    // polished wheel bands
    ctx.fillStyle = "rgba(48,46,42,0.13)";
    ctx.fillRect(318, 0, 112, 1024);
    ctx.fillRect(594, 0, 112, 1024);
    // damp patches (soft)
    for (let i = 0; i < 18; i++) {
      const x = r() * 1024, y = r() * 1024, rad = 26 + r() * 92;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(38,40,42,0.28)");
      g.addColorStop(1, "rgba(38,40,42,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
    // darker repair patches
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = "rgba(54,52,48,0.32)";
      ctx.fillRect(r() * 900, r() * 1024, 60 + r() * 90, 40 + r() * 70);
    }
    // hairline cracks
    ctx.strokeStyle = "rgba(36,33,29,0.45)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 16; i++) {
      let x = r() * 1024, y = r() * 1024;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 100; y += (r() - 0.5) * 100; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // grime at road edges
    const edgeL = ctx.createLinearGradient(0, 0, 120, 0);
    edgeL.addColorStop(0, "rgba(40,44,32,0.38)"); edgeL.addColorStop(1, "rgba(40,44,32,0)");
    ctx.fillStyle = edgeL; ctx.fillRect(0, 0, 120, 1024);
    const edgeR = ctx.createLinearGradient(904, 0, 1024, 0);
    edgeR.addColorStop(0, "rgba(40,44,32,0)"); edgeR.addColorStop(1, "rgba(40,44,32,0.38)");
    ctx.fillStyle = edgeR; ctx.fillRect(904, 0, 120, 1024);
    // leaf litter
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = r() > 0.6 ? "rgba(148,104,50,0.5)" : r() > 0.5 ? "rgba(112,92,56,0.5)" : "rgba(84,96,52,0.45)";
      ctx.beginPath();
      ctx.ellipse(r() * 1024, r() * 1024, 1.8 + r() * 3.6, 1 + r() * 2.2, r() * 3, 0, 7);
      ctx.fill();
    }
  });
  // height field with the SAME running bond → genuine relief, softer bevels
  const heightCanvas = makeCanvas(512, 512, (ctx) => {
    const r3 = mulberry32(1209);
    ctx.fillStyle = "#8a8a8a";
    ctx.fillRect(0, 0, 512, 512);
    const slab = 512 / slabs;
    for (let sy = 0; sy < slabs; sy++) {
      const off = sy % 2 ? slab / 2 : 0;
      for (let sx = -1; sx <= slabs; sx++) {
        const x0 = sx * slab + off;
        const v = 122 + Math.floor(r3() * 38);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x0 + 2, sy * slab + 2, slab - 4, slab - 4);
        ctx.fillRect(x0 - 512 + 2, sy * slab + 2, slab - 4, slab - 4);
        ctx.fillRect(x0 + 512 + 2, sy * slab + 2, slab - 4, slab - 4);
        const cx = x0 + slab / 2, cy = sy * slab + slab / 2;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, slab * 0.6);
        g.addColorStop(0, "rgba(255,255,255,0.14)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x0, sy * slab, slab, slab);
        for (let i = 0; i < 26; i++) {
          const v2 = 98 + Math.floor(r3() * 70);
          ctx.fillStyle = `rgba(${v2},${v2},${v2},0.22)`;
          ctx.fillRect(x0 + r3() * slab, sy * slab + r3() * slab, 2, 2);
        }
      }
      ctx.strokeStyle = "#2c2c2c";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, sy * slab); ctx.lineTo(512, sy * slab); ctx.stroke();
      ctx.beginPath();
      for (let sx = -1; sx <= slabs; sx++) {
        const x = sx * slab + off;
        ctx.moveTo(x, sy * slab); ctx.lineTo(x, sy * slab + slab);
      }
      ctx.stroke();
    }
  });
  const r2 = mulberry32(1208);
  const rough = canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = "rgb(214,214,214)";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "rgb(238,238,238)";
    for (let i = 0; i <= 8; i++) {
      ctx.fillRect(0, i * 64 - 2, 512, 4);
      for (let row = 0; row < 8; row++) {
        const off = row % 2 ? 32 : 0;
        ctx.fillRect(i * 64 + off - 2, row * 64, 4, 64);
      }
    }
    ctx.fillStyle = "rgb(134,134,134)";
    ctx.fillRect(159, 0, 56, 512);
    ctx.fillRect(297, 0, 56, 512);
    for (let i = 0; i < 18; i++) {
      const x = r2() * 512, y = r2() * 512, rad = 14 + r2() * 54;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(60,60,60,0.6)");
      g.addColorStop(1, "rgba(60,60,60,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
    speckle(ctx, r2, 512, 512, 8000, "#9a9a9a", "#f4f4f4", 0.18);
  }, false, false);
  return { map: texFromCanvas(mapCanvas), normal: heightToNormal(heightCanvas, 1.35), rough };
}

/** Soft leaf-shadow blotches for dappled light patches on the road. */
function makeDappleTexture() {
  const r = mulberry32(9911);
  return canvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 110; i++) {
      const x = r() * 256, y = r() * 256;
      const rad = 8 + r() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(16,22,14,0.34)");
      g.addColorStop(0.7, "rgba(16,22,14,0.18)");
      g.addColorStop(1, "rgba(16,22,14,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, 7);
      ctx.fill();
    }
  });
}

function makeSidewalkTexture() {
  const r = mulberry32(3307);
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = "#847e72";
    ctx.fillRect(0, 0, 512, 512);
    // long pavement slabs (2 across × 4 along)
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 2; x++) {
        const v = 126 + Math.floor(r() * 30);
        const warm = Math.floor(r() * 10 - 3);
        ctx.fillStyle = `rgb(${v + warm},${v},${v - 12})`;
        ctx.fillRect(x * 256 + 3, y * 128 + 3, 250, 122);
        for (let i = 0; i < 20; i++) {
          ctx.fillStyle = r() > 0.5 ? "rgba(58,54,46,0.10)" : "rgba(214,206,188,0.08)";
          ctx.beginPath();
          ctx.ellipse(x * 256 + r() * 256, y * 128 + r() * 128, 6 + r() * 30, 4 + r() * 14, r() * 3, 0, 7);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(232,224,204,0.10)";
        ctx.fillRect(x * 256 + 3, y * 128 + 3, 250, 3);
      }
    }
    ctx.strokeStyle = "rgba(46,42,36,0.9)";
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, 512, 512);
    ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.stroke();
    for (let y = 0; y <= 512; y += 128) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
    speckle(ctx, r, 512, 512, 14000, "#575147", "#c9c0aa", 0.13);
    // damp stains creeping from the kerb edge (v near 0 in texture space)
    for (let i = 0; i < 14; i++) {
      const x = r() * 512, y = r() * 512, rad = 18 + r() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(44,48,44,0.22)"); g.addColorStop(1, "rgba(44,48,44,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
    }
    // moss in the joints
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = "rgba(72,90,50,0.35)";
      const onV = r() > 0.4;
      ctx.fillRect(onV ? r() * 512 : 252 + r() * 8, onV ? Math.floor(r() * 4) * 128 + (r() - 0.5) * 5 : r() * 512, 2 + r() * 4, 1.6);
    }
  });
}

function makeStoneWallTexture() {
  const r = mulberry32(4451);
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = "#4c463c";
    ctx.fillRect(0, 0, 512, 512);
    let y = 0;
    while (y < 512) {
      const rh = 40 + r() * 30;
      let x = -r() * 40;
      while (x < 512) {
        const w = 58 + r() * 86;
        const v = 92 + Math.floor(r() * 72);
        const warm = Math.floor(r() * 16 - 6);
        ctx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm / 2)},${v - 14})`;
        ctx.beginPath();
        ctx.roundRect(x + 2.5, y + 2.5, w - 5, rh - 5, 6);
        ctx.fill();
        // per-stone mottling
        for (let i = 0; i < 7; i++) {
          ctx.fillStyle = r() > 0.5 ? "rgba(44,40,34,0.13)" : "rgba(216,206,184,0.10)";
          ctx.beginPath();
          ctx.ellipse(x + 4 + r() * (w - 8), y + 4 + r() * (rh - 8), 3 + r() * 12, 2 + r() * 7, r() * 3, 0, 7);
          ctx.fill();
        }
        // bevel light/shade
        ctx.fillStyle = "rgba(240,232,212,0.14)";
        ctx.fillRect(x + 5, y + 3, w - 10, 3);
        ctx.fillStyle = "rgba(22,19,15,0.22)";
        ctx.fillRect(x + 4, y + rh - 7, w - 8, 4);
        x += w;
      }
      y += rh;
    }
    // mortar shadows read already; add fine grain + damp base + moss
    speckle(ctx, r, 512, 512, 16000, "#38332b", "#c6b99e", 0.16);
    const damp = ctx.createLinearGradient(0, 512, 0, 330);
    damp.addColorStop(0, "rgba(34,42,32,0.42)");
    damp.addColorStop(1, "rgba(34,42,32,0)");
    ctx.fillStyle = damp;
    ctx.fillRect(0, 330, 512, 182);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = r() > 0.5 ? "rgba(66,86,46,0.30)" : "rgba(48,62,38,0.30)";
      ctx.beginPath();
      ctx.ellipse(r() * 512, 512 - r() * 170, 6 + r() * 26, 4 + r() * 13, r() * 3, 0, 7);
      ctx.fill();
    }
    // rain streaks
    for (let i = 0; i < 26; i++) {
      const x = r() * 512;
      const g = ctx.createLinearGradient(0, 0, 0, 220);
      g.addColorStop(0, "rgba(40,38,32,0.16)"); g.addColorStop(1, "rgba(40,38,32,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, r() * 160, 2 + r() * 5, 180);
    }
  });
}

function makeWoodTexture() {
  const r = mulberry32(2210);
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = "#7d5f3e";
    ctx.fillRect(0, 0, 512, 512);
    const ph = 64;
    for (let row = 0; row < 512 / ph + 1; row++) {
      const v = Math.floor(r() * 30 - 15);
      const grey = r() * 0.25; // weathered grey-brown wash on some planks
      ctx.fillStyle = `rgb(${128 + v - grey * 34 | 0},${97 + v * 0.7 - grey * 26 | 0},${62 + v * 0.5 - grey * 12 | 0})`;
      ctx.fillRect(0, row * ph + 1.5, 512, ph - 3);
      // long grain streaks
      for (let i = 0; i < 26; i++) {
        const y0 = row * ph + 4 + r() * (ph - 8);
        ctx.strokeStyle = r() > 0.45 ? "rgba(74,50,28,0.35)" : "rgba(196,158,110,0.30)";
        ctx.lineWidth = 0.8 + r() * 1.6;
        ctx.beginPath();
        ctx.moveTo(-4, y0);
        ctx.bezierCurveTo(140, y0 + (r() - 0.5) * 5, 340, y0 + (r() - 0.5) * 5, 516, y0 + (r() - 0.5) * 3);
        ctx.stroke();
      }
      // knots
      for (let i = 0; i < 2; i++) {
        if (r() > 0.6) continue;
        const kx = r() * 512, ky = row * ph + ph / 2 + (r() - 0.5) * 14;
        for (let ring = 5; ring > 0; ring--) {
          ctx.strokeStyle = `rgba(70,44,24,${0.16 + ring * 0.05})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(kx, ky, ring * 3.2, ring * 2.1, 0.2, 0, 7);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(52,32,16,0.8)";
        ctx.beginPath(); ctx.ellipse(kx, ky, 3, 2.2, 0.2, 0, 7); ctx.fill();
      }
      ctx.fillStyle = "rgba(40,26,14,0.85)";
      ctx.fillRect(0, row * ph, 512, 2.5);
      ctx.fillStyle = "rgba(230,205,165,0.18)";
      ctx.fillRect(0, row * ph + 2.5, 512, 2);
    }
    speckle(ctx, r, 512, 512, 9000, "#54402a", "#c8a878", 0.10);
  });
}

const FACADE_BASES = ["#ded0b2", "#e3d3ac", "#d8c9a8", "#e6d9c2", "#cfc3a9", "#b9ac93"];
const NIGHT_FACADE_BASES = ["#2c3344", "#3a3038", "#26313f", "#322f3d", "#38312a", "#2a3442"];
const DAY_PLAIN_TINTS = [0xffffff, 0xe9ddc6, 0xdcc9ab, 0xf0e2cc, 0xe3d6bd, 0xead9bc];
const NIGHT_PLAIN_TINTS = [0x4c566b, 0x5d5348, 0x47536a, 0x554f63, 0x5d564b, 0x4e5a6b];
const SHUTTER_COLORS = ["#42594a", "#6d4a3c", "#3d4f63", "#5d5142", "#474a4d"];

function drawStoneCourses(
  ctx: CanvasRenderingContext2D, r: () => number,
  x0: number, y0: number, w: number, h: number, base: string,
) {
  ctx.fillStyle = base;
  ctx.fillRect(x0, y0, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  let y = y0;
  while (y < y0 + h) {
    const rh = 26 + r() * 22;
    let x = x0 - r() * 30;
    while (x < x0 + w) {
      const sw = 52 + r() * 78;
      const v = 138 + Math.floor(r() * 52);
      const warm = Math.floor(r() * 14 - 5);
      ctx.fillStyle = `rgb(${v + warm},${v + warm * 0.6 | 0},${v - 16})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, sw - 4, rh - 4, 4);
      ctx.fill();
      ctx.fillStyle = "rgba(238,230,210,0.13)";
      ctx.fillRect(x + 4, y + 3, sw - 8, 3);
      ctx.fillStyle = "rgba(30,26,20,0.20)";
      ctx.fillRect(x + 3, y + rh - 6, sw - 6, 3.5);
      x += sw;
    }
    y += rh;
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(44,40,34,0.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 + 1, y0 + 1, w - 2, h - 2);
}

function drawFacadeWindow(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  r: () => number, shutter: string | null, flower: boolean,
  ectx: CanvasRenderingContext2D | null, night: boolean,
) {
  // stone surround: lintel + side reveals catching light
  ctx.fillStyle = night ? "#6d6a72" : "#c9bda2";
  ctx.fillRect(x - 9, y - 11, w + 18, 10);
  ctx.fillRect(x - 9, y - 11, 7, h + 11);
  ctx.fillRect(x + w + 2, y - 11, 7, h + 11);
  ctx.fillStyle = "rgba(255,250,238,0.5)";
  ctx.fillRect(x - 9, y - 11, w + 18, 2.5);
  ctx.fillStyle = "rgba(40,34,26,0.35)";
  ctx.fillRect(x + w + 2, y - 11, 7, h + 11);
  // deep frame reveal
  ctx.fillStyle = "#2b261e";
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  // glass: sky reflection or dim interior with curtain
  const lit = night ? r() > 0.42 : r() > 0.82;
  const g = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  if (lit) {
    if (night) { g.addColorStop(0, "#ffca7d"); g.addColorStop(1, "#9a6428"); }
    else { g.addColorStop(0, "#9c7d52"); g.addColorStop(1, "#65503a"); }
  } else if (night) {
    g.addColorStop(0, "#26385a"); g.addColorStop(0.55, "#16253f"); g.addColorStop(1, "#0b1424");
  } else { g.addColorStop(0, "#96a7b4"); g.addColorStop(0.55, "#5d6d79"); g.addColorStop(1, "#3d4a54"); }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (lit) {
    // curtain: soft vertical bands on the right half + blind shadow at top
    ctx.fillStyle = "rgba(226,205,168,0.28)";
    for (let i = 0; i < 5; i++) ctx.fillRect(x + w * 0.52 + i * (w * 0.09), y, w * 0.045, h);
    ctx.fillStyle = "rgba(30,24,16,0.35)";
    ctx.fillRect(x, y, w, h * 0.14);
  } else {
    ctx.fillStyle = "rgba(244,248,252,0.20)";
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h - 4);
    ctx.lineTo(x + w * 0.34, y + 3);
    ctx.lineTo(x + w * 0.52, y + 3);
    ctx.lineTo(x + w * 0.2, y + h - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(24,30,34,0.16)";
    ctx.fillRect(x + w * 0.62, y, w * 0.38, h); // interior darkness depth
  }
  if (lit && ectx) {
    const eg = ectx.createLinearGradient(x, y, x + w * 0.3, y + h);
    eg.addColorStop(0, "#ffc978"); eg.addColorStop(1, "#c07f3a");
    ectx.fillStyle = eg;
    ectx.fillRect(x, y, w, h);
    ectx.fillStyle = "rgba(60,35,10,0.55)";
    for (let i = 0; i < 5; i++) ectx.fillRect(x + w * 0.52 + i * (w * 0.09), y, w * 0.045, h);
    ectx.fillRect(x, y, w, h * 0.14);
  }
  // thin dark mullions
  ctx.fillStyle = "#241f18";
  ctx.fillRect(x + w / 2 - 2, y, 4, h);
  ctx.fillRect(x, y + h * 0.42 - 2, w, 4);
  ctx.fillRect(x, y + h * 0.12 - 1.5, w, 3);
  if (ectx) {
    ectx.fillStyle = "#000000";
    ectx.fillRect(x + w / 2 - 2, y, 4, h);
    ectx.fillRect(x, y + h * 0.42 - 2, w, 4);
    ectx.fillRect(x, y + h * 0.12 - 1.5, w, 3);
  }
  // sill with shadow beneath
  ctx.fillStyle = "#d3c6aa";
  ctx.fillRect(x - 12, y + h + 3, w + 24, 8);
  ctx.fillStyle = "rgba(255,251,240,0.55)";
  ctx.fillRect(x - 12, y + h + 3, w + 24, 2.5);
  ctx.fillStyle = "rgba(36,30,22,0.30)";
  ctx.fillRect(x - 12, y + h + 11, w + 24, 5);
  // rain streak below the sill
  if (r() > 0.45) {
    const sg = ctx.createLinearGradient(0, y + h + 14, 0, y + h + 90);
    sg.addColorStop(0, "rgba(66,58,44,0.20)");
    sg.addColorStop(1, "rgba(66,58,44,0)");
    ctx.fillStyle = sg;
    ctx.fillRect(x + w * 0.2, y + h + 14, w * 0.45, 76);
  }
  if (shutter) {
    for (const sx of [x - 38, x + w + 9]) {
      ctx.fillStyle = shutter;
      ctx.fillRect(sx, y - 4, 27, h + 8);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      for (let ly = y + 4; ly < y + h; ly += 6) ctx.fillRect(sx + 2, ly, 23, 1.6);
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ctx.fillRect(sx + 2, y - 2, 3, h + 4);
      ctx.strokeStyle = "rgba(18,16,12,0.6)";
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, y - 4, 27, h + 8);
      ctx.fillStyle = "rgba(30,26,20,0.28)";
      ctx.fillRect(sx, y + h + 4, 27, 4);
    }
  }
  if (flower) {
    ctx.fillStyle = "#3d2c1c";
    ctx.fillRect(x - 8, y + h + 12, w + 16, 11);
    ctx.fillStyle = "rgba(255,250,238,0.25)";
    ctx.fillRect(x - 8, y + h + 12, w + 16, 2);
    for (let i = 0; i < 18; i++) {
      const fx = x - 4 + r() * (w + 8);
      ctx.fillStyle = r() > 0.6 ? "#47663a" : r() > 0.5 ? "#a84a58" : "#cf93a4";
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(fx, y + h + 9 - r() * 4, 2 + r() * 2.6, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function makeFacadeTexture(variant: number, night = false) {
  const r = mulberry32(5000 + variant * 131);
  const W = 768, H = 1152;
  const emissiveCanvas = night ? makeCanvas(W, H, (c) => { c.fillStyle = "#000000"; c.fillRect(0, 0, W, H); }) : null;
  const ectx = emissiveCanvas ? emissiveCanvas.getContext("2d") : null;
  const colorCanvas = makeCanvas(W, H, (ctx) => {
    ctx.fillStyle = night ? NIGHT_FACADE_BASES[variant % NIGHT_FACADE_BASES.length] : FACADE_BASES[variant % FACADE_BASES.length];
    ctx.fillRect(0, 0, W, H);
    const stone = variant === 5;
    if (stone) {
      drawStoneCourses(ctx, r, 0, 0, W, H, night ? "#3d434f" : "#8d8271");
    } else {
      // plaster mottling + weather patches
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = r() > 0.5 ? (night ? "rgba(10,14,24,0.16)" : "rgba(120,104,78,0.07)") : (night ? "rgba(120,150,200,0.06)" : "rgba(250,242,222,0.07)");
        ctx.beginPath();
        ctx.ellipse(r() * W, r() * H, 12 + r() * 60, 8 + r() * 34, r() * 3, 0, 7);
        ctx.fill();
      }
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = r() > 0.5 ? (night ? "rgba(6,10,20,0.18)" : "rgba(108,92,68,0.10)") : (night ? "rgba(90,120,170,0.08)" : "rgba(244,236,214,0.10)");
        ctx.fillRect(r() * (W - 90), r() * (H - 300), 30 + r() * 70, 22 + r() * 60);
      }
    }
    // floor string courses (subtle horizontal ledges)
    for (const fy of [288, 576, 864]) {
      ctx.fillStyle = "rgba(246,238,218,0.5)";
      ctx.fillRect(0, fy, W, 4);
      ctx.fillStyle = "rgba(52,44,32,0.28)";
      ctx.fillRect(0, fy + 4, W, 5);
    }
    if (!stone && variant === 0) {
      // weathered timber framing on one variant: thin beams only, no diagonals
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = "#5a4630";
      for (const fy of [288, 576, 864]) ctx.fillRect(0, fy - 4, W, 8);
      for (let x = 192; x < W; x += 192) ctx.fillRect(x - 3, 0, 6, 864);
      ctx.fillStyle = "rgba(246,238,218,0.16)";
      for (const fy of [288, 576, 864]) ctx.fillRect(0, fy - 4, W, 1.8);
      ctx.globalAlpha = 1;
    }
    const shutterCol = () => (r() > 0.55 ? SHUTTER_COLORS[Math.floor(r() * SHUTTER_COLORS.length)] : null);
    const cols = [96, 288, 480, 672];
    // three upper floors of windows, correctly proportioned for a tall face
    for (const fy of [0, 288, 576]) {
      for (const cx of cols) {
        if ((cx + fy + variant * 37) % 5 === 0) continue; // occasional bricked bay
        drawFacadeWindow(ctx, cx - 36, fy + 74, 72, 122, r, shutterCol(), r() > 0.82, ectx, night);
      }
    }
    // ground floor: stone band from 864 → 1152
    drawStoneCourses(ctx, r, 0, 870, W, H - 870, night ? "#2e333d" : "#7b7263");
    ctx.fillStyle = "rgba(246,238,218,0.35)";
    ctx.fillRect(0, 866, W, 4);
    const doorX = 120 + Math.floor(r() * 3) * 190;
    if (variant === 3 || variant === 4) {
      // shopfront with sign board + striped awning
      const shopTxt = variant === 3 ? "CAFÉ · BLUMEN" : "BÄCKEREI · KAFFEE";
      const neonCol = variant === 3 ? "#ff5da2" : "#ffb02e";
      ctx.fillStyle = night ? "#0a0a14" : (variant === 3 ? "#31413a" : "#5d2d24");
      ctx.fillRect(84, 896, 600, 44);
      ctx.font = "600 27px Georgia, serif";
      ctx.textAlign = "center";
      if (night) {
        ctx.save();
        ctx.shadowColor = neonCol; ctx.shadowBlur = 22;
        ctx.fillStyle = neonCol;
        ctx.fillText(shopTxt, 384, 927); ctx.fillText(shopTxt, 384, 927);
        ctx.shadowBlur = 0; ctx.fillStyle = "#fff4e0";
        ctx.fillText(shopTxt, 384, 927);
        ctx.restore();
        if (ectx) {
          ectx.save();
          ectx.font = "600 27px Georgia, serif"; ectx.textAlign = "center";
          ectx.shadowColor = neonCol; ectx.shadowBlur = 18; ectx.fillStyle = neonCol;
          ectx.fillText(shopTxt, 384, 927); ectx.fillText(shopTxt, 384, 927);
          ectx.restore();
        }
      } else {
        ctx.fillStyle = "#efe3c8";
        ctx.fillText(shopTxt, 384, 927);
      }
      // awning: sloped striped canvas with scalloped shade
      const awY = 946;
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = night ? (i % 2 ? "#27333f" : "#4a3b46") : (i % 2 ? "#6d7a5e" : "#ddd2b8");
        ctx.beginPath();
        ctx.moveTo(96 + i * 36, awY);
        ctx.lineTo(132 + i * 36, awY);
        ctx.lineTo(140 + i * 36, awY + 42);
        ctx.lineTo(104 + i * 36, awY + 42);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "rgba(30,26,20,0.30)";
      ctx.fillRect(96, awY + 42, 576, 7);
      // shop glass with dim interior shelves
      const sg = ctx.createLinearGradient(0, 1000, 0, 1146);
      if (night) { sg.addColorStop(0, "#ffca7d"); sg.addColorStop(1, "#9a6428"); }
      else { sg.addColorStop(0, "#3d4a4c"); sg.addColorStop(1, "#232a2c"); }
      ctx.fillStyle = sg;
      ctx.fillRect(104, 1002, 560, 146);
      if (night && ectx) {
        const eg2 = ectx.createLinearGradient(0, 1000, 0, 1146);
        eg2.addColorStop(0, "#ffc978"); eg2.addColorStop(1, "#8a5a24");
        ectx.fillStyle = eg2;
        ectx.fillRect(104, 1002, 560, 146);
        ectx.fillStyle = "rgba(40,22,4,0.8)";
        for (let sh = 0; sh < 3; sh++) ectx.fillRect(130, 1030 + sh * 36, 510, 5);
      }
      ctx.fillStyle = "rgba(224,200,150,0.16)";
      for (let sh = 0; sh < 3; sh++) ctx.fillRect(130, 1030 + sh * 36, 510, 5);
      ctx.fillStyle = "rgba(240,244,246,0.10)";
      ctx.beginPath();
      ctx.moveTo(150, 1142); ctx.lineTo(330, 1008); ctx.lineTo(420, 1008); ctx.lineTo(260, 1142);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#26221c";
      ctx.lineWidth = 7;
      ctx.strokeRect(104, 1002, 560, 146);
      ctx.lineWidth = 5;
      for (const mx of [244, 384, 524]) { ctx.beginPath(); ctx.moveTo(mx, 1002); ctx.lineTo(mx, 1148); ctx.stroke(); }
    } else {
      // arched plank door with stone surround + iron bands
      const dw = 118, dh = 206, dx = doorX, dy = H - dh - 12;
      ctx.fillStyle = "#c4b79e";
      ctx.beginPath();
      ctx.moveTo(dx - 14, H - 8);
      ctx.lineTo(dx - 14, dy + 44);
      ctx.arc(dx + dw / 2, dy + 44, dw / 2 + 14, Math.PI, 0);
      ctx.lineTo(dx + dw + 14, H - 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#513823";
      ctx.beginPath();
      ctx.moveTo(dx, H - 12);
      ctx.lineTo(dx, dy + 48);
      ctx.arc(dx + dw / 2, dy + 48, dw / 2, Math.PI, 0);
      ctx.lineTo(dx + dw, H - 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(24,14,8,0.55)";
      ctx.lineWidth = 2.5;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath(); ctx.moveTo(dx + (i * dw) / 5, dy + 52); ctx.lineTo(dx + (i * dw) / 5, H - 12); ctx.stroke();
      }
      ctx.fillStyle = "#221d18";
      ctx.fillRect(dx + 2, dy + 66, dw - 4, 9);
      ctx.fillRect(dx + 2, dy + dh - 52, dw - 4, 9);
      ctx.fillStyle = "#c9a959";
      ctx.beginPath(); ctx.arc(dx + dw - 18, dy + dh * 0.52, 5, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(30,26,20,0.35)";
      ctx.beginPath(); ctx.ellipse(dx + dw / 2, H - 6, dw * 0.75, 8, 0, 0, 7); ctx.fill();
      if (night) {
        // small neon name-plate over the door, glowing on the emissive map
        const pc = ["#22d3ee", "#ff2d95", "#facc15", "#4ade80"][variant % 4];
        for (const c2 of [ctx, ectx] as (CanvasRenderingContext2D | null)[]) {
          if (!c2) continue;
          c2.save();
          c2.fillStyle = "#0a0a14";
          c2.fillRect(dx - 8, dy - 42, dw + 16, 38);
          c2.shadowColor = pc; c2.shadowBlur = 14;
          c2.strokeStyle = pc; c2.lineWidth = 5;
          c2.strokeRect(dx - 4, dy - 38, dw + 8, 30);
          c2.shadowBlur = 0;
          c2.strokeStyle = "rgba(255,255,255,0.85)"; c2.lineWidth = 1.8;
          c2.strokeRect(dx - 4, dy - 38, dw + 8, 30);
          c2.restore();
        }
      }
      // flanking ground windows (one barred)
      const others = cols.filter((c) => Math.abs(c - (doorX + 59)) > 130);
      others.slice(0, 2).forEach((cx, i) => {
        drawFacadeWindow(ctx, cx - 40, 958, 80, 128, r, null, i === 0 && r() > 0.5, ectx, night);
        if (i === 1) {
          ctx.fillStyle = "rgba(28,24,20,0.75)";
          for (let bx = cx - 34; bx < cx + 38; bx += 12) ctx.fillRect(bx, 956, 4, 132);
        }
      });
    }
    // hairline cracks + grime + splash zone
    ctx.strokeStyle = "rgba(52,44,34,0.30)";
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      let x = r() * W, y = r() * 300;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 26; y += 24 + r() * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    speckle(ctx, r, W, H, 11000, "#5a4c38", "#fff6e0", 0.08);
    const splash = ctx.createLinearGradient(0, H - 74, 0, H);
    splash.addColorStop(0, "rgba(40,34,26,0)");
    splash.addColorStop(1, "rgba(40,34,26,0.42)");
    ctx.fillStyle = splash;
    ctx.fillRect(0, H - 74, W, 74);
  });
  // matching relief map from the same artwork (glass/beams recess, sills proud)
  const bumpCanvas = makeCanvas(W, H, (ctx) => {
    ctx.fillStyle = "#8a8a8a";
    ctx.fillRect(0, 0, W, H);
    ctx.filter = "grayscale(1) contrast(1.3)";
    ctx.globalAlpha = 0.92;
    ctx.drawImage(colorCanvas, 0, 0);
    ctx.globalAlpha = 1;
    ctx.filter = "none";
  });
  return { map: texFromCanvas(colorCanvas, true, true), bump: texFromCanvas(bumpCanvas, false, true), emissive: emissiveCanvas ? texFromCanvas(emissiveCanvas, true, true) : null };
}

function makePlasterTexture() {
  const r = mulberry32(6123);
  const tex = canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = "#d8cdb4";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = r() > 0.5 ? "rgba(122,106,80,0.08)" : "rgba(248,240,220,0.08)";
      ctx.beginPath();
      ctx.ellipse(r() * 512, r() * 512, 8 + r() * 52, 6 + r() * 30, r() * 3, 0, 7);
      ctx.fill();
    }
    speckle(ctx, r, 512, 512, 16000, "#8d8069", "#f2e9d4", 0.12);
    for (let i = 0; i < 14; i++) {
      const x = r() * 512;
      const g = ctx.createLinearGradient(0, 0, 0, 300);
      g.addColorStop(0, "rgba(84,72,54,0.14)");
      g.addColorStop(1, "rgba(84,72,54,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, r() * 200, 2 + r() * 6, 240);
    }
    ctx.strokeStyle = "rgba(70,60,46,0.35)";
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 5; i++) {
      let x = r() * 512, y = r() * 200;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 30; y += 26 + r() * 26; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  tex.repeat.set(2.5, 2.5);
  return tex;
}

function makeRoofTexture(clay: boolean) {
  const r = mulberry32(clay ? 7781 : 7782);
  return canvasTex(512, 512, (ctx) => {
    ctx.fillStyle = clay ? "#6e4030" : "#383c42";
    ctx.fillRect(0, 0, 512, 512);
    const rh = 42, tw = 46;
    for (let row = -1; row < 512 / rh + 1; row++) {
      const off = row % 2 ? -tw / 2 : 0;
      for (let x = off; x < 512 + tw; x += tw) {
        const v = Math.floor(r() * 36 - 10);
        ctx.fillStyle = clay
          ? `rgb(${132 + v},${74 + v * 0.62 | 0},${54 + v * 0.4 | 0})`
          : `rgb(${58 + v},${63 + v},${72 + v})`;
        ctx.beginPath();
        ctx.roundRect(x + 1.5, row * rh, tw - 3, rh + 10, 7);
        ctx.fill();
        // top light catch + bottom shadow lip (each shingle reads in 3D)
        ctx.fillStyle = "rgba(255,244,224,0.13)";
        ctx.fillRect(x + 3, row * rh + 2, tw - 6, 3);
        ctx.fillStyle = "rgba(0,0,0,0.30)";
        ctx.fillRect(x + 1.5, row * rh + rh + 4, tw - 3, 5);
        if (r() > 0.86) { // mossy tile
          ctx.fillStyle = "rgba(78,94,52,0.35)";
          ctx.beginPath();
          ctx.ellipse(x + tw / 2, row * rh + rh * 0.6, 9, 6, r() * 3, 0, 7);
          ctx.fill();
        }
      }
    }
    speckle(ctx, r, 512, 512, 8000, "#24211d", "#cfc4ae", 0.08);
  });
}

function makeLeafTexture() {
  const r = mulberry32(7717);
  // transparent cluster of many small leaves with a feathered edge so the
  // card silhouette never shows as a hard rectangle
  return canvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    // deep shadow-leaf underlayer so cards never look hollow
    for (let i = 0; i < 170; i++) {
      ctx.fillStyle = `hsl(${95 + r() * 30},${28 + r() * 18}%,${16 + r() * 10}%)`;
      ctx.beginPath();
      ctx.ellipse(24 + r() * 208, 24 + r() * 208, 6 + r() * 10, 4 + r() * 7, r() * 3, 0, 7);
      ctx.fill();
    }
    for (let i = 0; i < 820; i++) {
      const x = 10 + r() * 236, y = 10 + r() * 236;
      const len = 8 + r() * 11, wid = len * (0.42 + r() * 0.22);
      const ang = r() * Math.PI * 2;
      const hue = 82 + r() * 34;
      const li = 19 + r() * 23;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = `hsl(${hue},${34 + r() * 22}%,${li}%)`;
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.quadraticCurveTo(0, -wid / 2, len / 2, 0);
      ctx.quadraticCurveTo(0, wid / 2, -len / 2, 0);
      ctx.fill();
      ctx.strokeStyle = "rgba(18,28,12,0.45)";
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
      ctx.fillStyle = "rgba(222,238,176,0.08)";
      ctx.beginPath();
      ctx.moveTo(-len / 4, -wid * 0.1);
      ctx.quadraticCurveTo(0, -wid * 0.28, len / 4, -wid * 0.04);
      ctx.quadraticCurveTo(0, -wid * 0.1, -len / 4, -wid * 0.1);
      ctx.fill();
      ctx.restore();
    }
    // feather the card edges (destination-in elliptical falloff)
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.translate(128, 128);
    ctx.scale(1, 0.8);
    const fade = ctx.createRadialGradient(0, 0, 36, 0, 0, 132);
    fade.addColorStop(0, "rgba(255,255,255,1)");
    fade.addColorStop(0.72, "rgba(255,255,255,0.85)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(-132, -132, 264, 264);
    ctx.restore();
  });
}

function makeBarkTexture() {
  const r = mulberry32(4242);
  const tex = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = "#5c4936";
    ctx.fillRect(0, 0, 256, 256);
    // vertical fissured bark ridges
    for (let i = 0; i < 46; i++) {
      const x = r() * 256;
      const w = 2 + r() * 7;
      ctx.fillStyle = r() > 0.5 ? "rgba(38,28,18,0.5)" : "rgba(146,118,88,0.4)";
      ctx.beginPath();
      ctx.moveTo(x, -6);
      for (let y = 0; y <= 256; y += 32) {
        ctx.lineTo(x + (r() - 0.5) * 7 + w / 2, y);
      }
      ctx.lineTo(x + w, 262);
      ctx.lineTo(x, 262);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = "rgba(30,22,14,0.55)";
      ctx.lineWidth = 1 + r() * 1.6;
      const x = r() * 256, y = r() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 8, y + 22 + r() * 40);
      ctx.stroke();
    }
    speckle(ctx, r, 256, 256, 5000, "#3a2d1e", "#a68a64", 0.16);
    // moss near the base (v≈0 bottom of canvas)
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = "rgba(66,84,44,0.4)";
      ctx.beginPath();
      ctx.ellipse(r() * 256, 256 - r() * 60, 4 + r() * 12, 3 + r() * 7, r() * 3, 0, 7);
      ctx.fill();
    }
  });
  tex.repeat.set(2, 1.4);
  return tex;
}

function makeLeafCardMaterial() {
  const tex = makeLeafTexture();
  const mat = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.95, metalness: 0,
  });
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.3,
  });
  return { mat, depth };
}

function makeCheckerTexture() {
  return canvasTex(128, 128, (ctx) => {
    const s = 16;
    for (let y = 0; y < 128 / s; y++) {
      for (let x = 0; x < 128 / s; x++) {
        ctx.fillStyle = (x + y) % 2 ? "#14161a" : "#f4f2ea";
        ctx.fillRect(x * s, y * s, s, s);
      }
    }
  });
}

function makeBannerTexture(fa: string, en: string, bg: string, fg: string, checker = false) {
  return canvasTex(1024, 128, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 128);
    if (checker) {
      const s = 16;
      for (let x = 0; x < 1024 / s; x++) {
        ctx.fillStyle = x % 2 ? "#14161a" : "#f4f2ea";
        ctx.fillRect(x * s, 0, s, s);
        ctx.fillStyle = x % 2 ? "#f4f2ea" : "#14161a";
        ctx.fillRect(x * s, 128 - s, s, s);
      }
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.font = "bold 54px Tahoma, Arial, sans-serif";
    ctx.fillText(fa, 512, checker ? 76 : 66);
    ctx.font = "600 24px Arial, sans-serif";
    ctx.globalAlpha = 0.85;
    ctx.fillText(en, 512, checker ? 102 : 100);
    ctx.globalAlpha = 1;
  });
}

function makeSignTexture(text: string, bg: string, fg: string) {
  return canvasTex(256, 160, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 240, 144);
    ctx.fillStyle = fg;
    ctx.font = "bold 42px Tahoma, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, 128, 96);
  }, true);
}

function gableRoofGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const tri = (a: number[], b: number[], c: number[], uvs: number[][]) => {
    pos.push(...a, ...b, ...c);
    uv.push(...uvs[0], ...uvs[1], ...uvs[2]);
  };
  tri([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [[0, 0], [1, 0], [0.5, 1]]);
  tri([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, 0], [[0, 0], [1, 0], [0.5, 1]]);
  const slopeLen = 1.12;
  tri([-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 1, 0], [[0, 0], [1, 0], [1, slopeLen]]);
  tri([-0.5, 0, -0.5], [0.5, 1, 0], [-0.5, 1, 0], [[0, 0], [1, slopeLen], [0, slopeLen]]);
  tri([0.5, 0, 0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [[0, 0], [1, 0], [1, slopeLen]]);
  tri([0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 1, 0], [[0, 0], [1, slopeLen], [0, slopeLen]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.addGroup(0, 6, 0);
  g.addGroup(6, 12, 1);
  g.computeVertexNormals();
  return g;
}

// ── exported item types (used by the engine) ────────────────────────────────
export interface ConeItem {
  group: THREE.Group;
  s: number;
  x: number;
  hit: boolean;
  fall: number;
  basePitch: number;
  baseYaw: number;
}

export interface SurfaceZone {
  s: number;
  x: number;
  halfLen: number;
  halfW: number;
  type: "oil" | "sand";
  inside: boolean;
}

export interface ObstacleItem {
  s: number;
  x: number;
  r: number;
}

const SIDEWALK_TOP = 0.09;
const FACADE_LAT = 2.9; // lateral offset of the building fronts

const NEON_COLORS = ["#ff2d95", "#22d3ee", "#facc15", "#4ade80", "#ef4444", "#a78bfa", "#fb923c", "#38bdf8"];

function makeNeonSignTexture(colorIdx: number, vertical: boolean): THREE.Texture {
  const color = NEON_COLORS[colorIdx];
  const W = vertical ? 128 : 256, H = vertical ? 256 : 128;
  const r = mulberry32(9000 + colorIdx * 37 + (vertical ? 3 : 101));
  const c = makeCanvas(W, H, (ctx) => {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#05060d"); bg.addColorStop(1, "#0c0e1a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(14, 14, W - 28, 3);
    const inset = 9;
    const borderPath = () => {
      ctx.beginPath();
      ctx.roundRect(inset, inset, W - inset * 2, H - inset * 2, 16);
    };
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = 18;
    ctx.strokeStyle = color; ctx.lineWidth = 7;
    borderPath(); ctx.stroke(); borderPath(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2.2;
    borderPath(); ctx.stroke();
    ctx.restore();
    const glyph = (gx: number, gy: number, gw: number, gh: number) => {
      ctx.save();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      const strokes = 3 + Math.floor(r() * 4);
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? color : "rgba(255,255,255,0.85)";
        ctx.lineWidth = pass === 0 ? 6.5 : 2;
        ctx.shadowColor = color; ctx.shadowBlur = pass === 0 ? 13 : 0;
        for (let k = 0; k < strokes; k++) {
          const kind = Math.floor(r() * 4);
          const sx = gx + 5 + r() * Math.max(4, gw - 10);
          const sy = gy + 5 + r() * Math.max(4, gh - 10);
          ctx.beginPath();
          if (kind === 0) { ctx.moveTo(gx + 3, sy); ctx.lineTo(gx + gw - 3, sy); }
          else if (kind === 1) { ctx.moveTo(sx, gy + 3); ctx.lineTo(sx, gy + gh - 3); }
          else if (kind === 2) { ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * gw * 0.7, sy + (r() - 0.5) * gh * 0.7); }
          else {
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx + gw * 0.3 * (r() > 0.5 ? 1 : -1), sy);
            ctx.lineTo(sx + gw * 0.3 * (r() > 0.5 ? 1 : -1), sy + gh * 0.32 * (r() > 0.5 ? 1 : -1));
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    };
    if (vertical) {
      const n = 4, gh = (H - 36) / n;
      for (let i = 0; i < n; i++) glyph(24, 18 + i * gh, W - 48, gh - 8);
    } else {
      const n = 4, gw = (W - 36) / n;
      for (let i = 0; i < n; i++) glyph(18 + i * gw, 24, gw - 8, H - 48);
    }
    ctx.fillStyle = "rgba(200,205,220,0.5)";
    for (const [sx, sy] of [[6, 6], [W - 10, 6], [6, H - 10], [W - 10, H - 10]] as const) {
      ctx.beginPath(); ctx.arc(sx + 2, sy + 2, 2.4, 0, 7); ctx.fill();
    }
  });
  return texFromCanvas(c, true, true);
}

function makeGlowTexture(): THREE.Texture {
  return canvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.85)");
    g.addColorStop(0.35, "rgba(255,255,255,0.32)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }, true);
}

function makeStreakTexture(): THREE.Texture {
  return canvasTex(128, 256, (ctx) => {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, 128, 256);
    const r = mulberry32(4242);
    for (let x = 0; x < 128; x += 2) {
      const edge = Math.sin((x / 127) * Math.PI);
      const a = Math.pow(edge, 1.1) * (0.5 + r() * 0.5);
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(255,255,255,${(a * 0.45).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 2, 256);
    }
  }, true);
}

function makeNeonEnvTexture(): THREE.Texture {
  const t = canvasTex(1024, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, "#03040c"); g.addColorStop(0.42, "#0d1530");
    g.addColorStop(0.52, "#2a1e4f"); g.addColorStop(0.58, "#131a33"); g.addColorStop(1, "#05070f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    const r = mulberry32(777);
    for (let i = 0; i < 110; i++) {
      const col = NEON_COLORS[Math.floor(r() * NEON_COLORS.length)];
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = 9;
      ctx.globalAlpha = 0.45 + r() * 0.55;
      ctx.fillStyle = col;
      ctx.fillRect(r() * 1024, 232 + r() * 58, 12 + r() * 66, 16 + r() * 66);
      ctx.restore();
    }
    for (let i = 0; i < 60; i++) {
      ctx.save();
      ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.5 + r() * 0.5;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(r() * 1024, 240 + r() * 44, 3 + r() * 10, 5 + r() * 16);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

export class HillWorld {
  cones: ConeItem[] = [];
  zones: SurfaceZone[] = [];
  obstacles: ObstacleItem[] = [];
  sun: THREE.DirectionalLight;

  private clouds: THREE.Sprite[] = [];
  private sky: THREE.Mesh;
  private elapsed = 0;
  private lampPositions: THREE.Vector3[] = [];
  private lampLights: THREE.PointLight[] = [];
  private buildingChunks: { group: THREE.Group; centerS: number }[] = [];
  private envDay: THREE.Texture | null = null;
  private envNight: THREE.Texture | null = null;
  private hemi!: THREE.HemisphereLight;
  private skyUniforms: Record<string, THREE.IUniform> = {};
  private roadMat!: THREE.MeshPhysicalMaterial;
  private puddleMat!: THREE.MeshStandardMaterial;
  private lampGlassMat!: THREE.MeshStandardMaterial;
  private facadeMats: THREE.MeshStandardMaterial[] = [];
  private facadeDayMaps: THREE.Texture[] = [];
  private facadeNight: ({ map: THREE.Texture; emissive: THREE.Texture } | null)[] = [];
  private plainMats: THREE.MeshStandardMaterial[] = [];
  private roofMats: THREE.MeshStandardMaterial[] = [];
  private dappleMeshes: THREE.Mesh[] = [];
  private boardMats: THREE.MeshStandardMaterial[] = [];
  private headlight!: THREE.SpotLight;
  private headlightTarget!: THREE.Object3D;
  private neonGroup = new THREE.Group();
  private neonPairs: { sign: THREE.Mesh; glow: THREE.Sprite; streak: THREE.Mesh | null; baseLen: number }[] = [];
  private neonPool: { colorIdx: number; mat: THREE.MeshBasicMaterial; glowMat: THREE.SpriteMaterial; streakMat: THREE.MeshBasicMaterial; mirrorMat: THREE.MeshBasicMaterial }[] = [];
  private runSeed = 0;

  constructor(private scene: THREE.Scene) {
    scene.fog = new THREE.FogExp2(0xe3d3ae, 0.0038);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x8fc0ec) },
        horizonColor: { value: new THREE.Color(0xf6e3bc) },
        bottomColor: { value: new THREE.Color(0xcbb490) },
        sunColor: { value: new THREE.Color(0xffd9a0) },
        sunDirection: { value: new THREE.Vector3(-0.38, 0.87, 0.29).normalize() },
        cloudA: { value: new THREE.Color(0.84, 0.87, 0.92) },
        cloudB: { value: new THREE.Color(1.05, 1.02, 0.97) },
        cloudAmt: { value: 0.7 },
        starAmt: { value: 0 },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vP;
        uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 bottomColor;
        uniform vec3 sunColor; uniform vec3 sunDirection;
        uniform vec3 cloudA; uniform vec3 cloudB;
        uniform float cloudAmt; uniform float starAmt;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.55;
          for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.07 + vec2(13.7, 7.3); a *= 0.5; }
          return v;
        }
        void main(){
          vec3 d = normalize(vP);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(horizonColor, topColor, pow(clamp(h,0.0,1.0),0.4))
                             : mix(horizonColor, bottomColor, clamp(-h*3.0,0.0,1.0));
          float s = max(dot(d, sunDirection), 0.0);
          col += sunColor * (pow(s,600.0)*1.8 + pow(s,20.0)*0.16);
          if (h > 0.015) {
            vec2 cuv = d.xz / (h + 0.22);
            float cn = fbm(cuv * 1.3 + vec2(3.7, 1.3));
            float cov = smoothstep(0.58, 0.82, cn) * smoothstep(0.015, 0.30, h);
            float shade = fbm(cuv * 3.0 + vec2(8.0, 2.0));
            vec3 cloudCol = mix(cloudA, cloudB, shade);
            cloudCol += sunColor * pow(s, 6.0) * 0.30;
            col = mix(col, cloudCol, cov * cloudAmt);
          }
          if (starAmt > 0.01 && h > 0.05) {
            vec2 sp2 = d.xz / max(h, 0.05);
            vec2 cell = floor(sp2 * 80.0);
            float sh2 = hash(cell);
            if (sh2 > 0.9965) {
              vec2 f2 = fract(sp2 * 80.0) - 0.5;
              float star = smoothstep(0.3, 0.0, length(f2)) * (0.45 + 0.55 * hash(cell + 7.0));
              col += vec3(0.8, 0.88, 1.0) * star * starAmt * smoothstep(0.05, 0.35, h);
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), skyMat);
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0xcfe0ee, 0x97855f, 0.9);
    scene.add(this.hemi);
    this.skyUniforms = skyMat.uniforms;
    this.sun = new THREE.DirectionalLight(0xffd7a6, 3.2);
    this.sun.castShadow = true;
    const smallShadow = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    this.sun.shadow.mapSize.set(smallShadow ? 1024 : 2048, smallShadow ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -44; sc.right = 44; sc.top = 44; sc.bottom = -44; sc.near = 5; sc.far = 180;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.12;
    scene.add(this.sun, this.sun.target);

    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xffc98c, 2.2, 13, 2);
      scene.add(pl);
      this.lampLights.push(pl);
    }
    // bike headlight — beam only switched on for the night stage
    this.headlight = new THREE.SpotLight(0xffe2b0, 0, 36, 0.46, 0.65, 1.4);
    this.headlightTarget = new THREE.Object3D();
    this.scene.add(this.headlight, this.headlightTarget);
    this.headlight.target = this.headlightTarget;

    this.buildGround();
    this.buildPuddles();
    this.buildRetainingWalls();
    this.buildBuildings();
    this.buildLamps();
    this.buildBarriers();
    this.buildPlanters();
    this.buildStreetTrees();
    this.buildDappleShadows();
    this.buildIvy();
    this.buildGardenWalls();
    this.buildGatesAndLines();
    this.buildDropsAndStairs();
    this.buildRampsAndPads();
    this.buildObstacles();
    this.buildDistanceBoards();
    this.buildNeonSigns();
    this.buildClouds();
  }

  terrainHeight(s: number, x: number): number {
    const base = roadHeight(s);
    const ax = Math.abs(x);
    if (ax <= halfWidthAt(s)) return base - 0.03;
    if (ax <= FACADE_LAT) return base + SIDEWALK_TOP;
    return base - 0.07;
  }

  /** Ribbon following the winding centreline. Offsets are lateral distances. */
  private ribbonPath(
    rows: number,
    s0: number,
    s1: number,
    offsets: number[] | ((s: number) => number[]),
    yFn: (s: number, off: number) => number,
    uvScaleS: number,
  ): THREE.BufferGeometry {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const colsN = (typeof offsets === "function" ? offsets(s0) : offsets).length;
    const fr = { x: 0, z: 0, yaw: 0 };
    for (let i = 0; i <= rows; i++) {
      const s = s0 + (i / rows) * (s1 - s0);
      (typeof offsets === "function" ? offsets(s) : offsets).forEach((off, c) => {
        pathFrameAt(s, off, fr);
        pos.push(fr.x, yFn(s, off), fr.z);
        uv.push(c / (colsN - 1), s / uvScaleS);
      });
    }
    for (let i = 0; i < rows; i++) {
      for (let c = 0; c < colsN - 1; c++) {
        const a = i * colsN + c;
        const b = a + colsN;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildGround() {
    const cobble = makeCobbleTextures();
    const roadMat = new THREE.MeshPhysicalMaterial({
      map: cobble.map, normalMap: cobble.normal, normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: cobble.rough, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.65,
      clearcoat: 0.08, clearcoatRoughness: 0.4,
      vertexColors: true,
    });
    this.roadMat = roadMat;
    const roadGeo = this.ribbonPath(2200, -15, TRACK_LENGTH + 15,
      (s) => [-halfWidthAt(s), 0, halfWidthAt(s)], (s) => roadHeight(s) + 0.02, 5);
    // slow per-row tint variation so the repeating tile never reads as a loop
    {
      const posAttr = roadGeo.getAttribute("position");
      const cols = new Float32Array(posAttr.count * 3);
      const rowCount = posAttr.count / 3;
      for (let i = 0; i < rowCount; i++) {
        const sRow = -15 + (i / (rowCount - 1)) * (TRACK_LENGTH + 30);
        const n = Math.sin(sRow * 0.021 + 1.3) * 0.5 + Math.sin(sRow * 0.0073) * 0.5;
        const tint = 0.89 + 0.17 * (n * 0.5 + 0.5);
        for (let c = 0; c < 3; c++) {
          const edge = c === 1 ? 1 : 0.95;
          const o = (i * 3 + c) * 3;
          cols[o] = tint * edge * 1.015;
          cols[o + 1] = tint * edge;
          cols[o + 2] = tint * edge * 0.985;
        }
      }
      roadGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    }
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    this.scene.add(road);

    const walkTex = makeSidewalkTexture();
    const walkMat = new THREE.MeshStandardMaterial({ map: walkTex, bumpMap: walkTex, bumpScale: 0.08, roughness: 0.95 });
    for (const side of [-1, 1]) {
      const offs = (s: number) => side < 0
        ? [-FACADE_LAT, -halfWidthAt(s)]
        : [halfWidthAt(s), FACADE_LAT];
      const geo = this.ribbonPath(1000, -15, TRACK_LENGTH + 15, offs, (s) => roadHeight(s) + SIDEWALK_TOP, 2.8);
      const m = new THREE.Mesh(geo, walkMat);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    const baseGeo = this.ribbonPath(440, -30, TRACK_LENGTH + 60, [-34, -16, -8, -FACADE_LAT, FACADE_LAT, 8, 16, 34],
      (s) => roadHeight(s) - 0.07, 4);
    const base = new THREE.Mesh(baseGeo, new THREE.MeshStandardMaterial({ map: walkTex, color: 0x8a857a, roughness: 1 }));
    base.receiveShadow = true;
    this.scene.add(base);
  }

  /** Rain puddles hugging the damp wheel tracks — mirror-bright patches. */
  private buildPuddles() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x394144, roughness: 0.05, metalness: 0.0,
      transparent: true, opacity: 0.88, envMapIntensity: 1.8,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
    this.puddleMat = mat;
    const fr = { x: 0, z: 0, yaw: 0 };
    const clearOf = (s: number) =>
      !DROPS.some((d) => Math.abs(d.s - s) < 8) &&
      !RAMPS.some((r2) => Math.abs(r2.s - s) < 9) &&
      !STAIRS.some((st) => Math.abs(st.s - s) < 9);
    for (let i = 0; i < 92; i++) {
      const s = 30 + rand() * (TRACK_LENGTH - 60);
      if (!clearOf(s)) continue;
      const hw = halfWidthAt(s);
      const x = (rand() * 2 - 1) * Math.max(0.2, hw - 0.95);
      const len = 1.7 + rand() * 2.8;
      const wid = 0.85 + rand() * 1.15;
      const rows = 6;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let ri = 0; ri <= rows; ri++) {
        const t = ri / rows;
        const ss = s - len / 2 + t * len;
        const wHalf = (wid / 2) * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, t))), 0.65);
        pathFrameAt(ss, x - wHalf, fr); pos.push(fr.x, roadHeight(ss) + 0.05, fr.z);
        pathFrameAt(ss, x + wHalf, fr); pos.push(fr.x, roadHeight(ss) + 0.05, fr.z);
        uv.push(0, t, 1, t);
      }
      for (let ri = 0; ri < rows; ri++) {
        const a = ri * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  /** Continuous stone wall behind the facades — shows through gaps on curves. */
  private buildRetainingWalls() {
    const tex = makeStoneWallTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 0.1, roughness: 0.95, side: THREE.DoubleSide });
    const fr = { x: 0, z: 0, yaw: 0 };
    for (const side of [-1, 1]) {
      const rows = 380;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= rows; i++) {
        const s = -15 + (i / rows) * (TRACK_LENGTH + 180);
        pathFrameAt(s, side * 2.94, fr);
        const gy = roadHeight(s);
        pos.push(fr.x, gy - 0.15, fr.z, fr.x, gy + 2.1, fr.z);
        uv.push(s / 4.2, 0, s / 4.2, 2.1 / 3.4);
      }
      for (let i = 0; i < rows; i++) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  private buildBuildings() {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const roofGeo = gableRoofGeometry();
    const plasterTex = makePlasterTexture();
    const facadeMats: THREE.MeshStandardMaterial[] = [];
    const plainMats: THREE.MeshStandardMaterial[] = [];
    const plainTints = DAY_PLAIN_TINTS;
    for (let v = 0; v < 6; v++) {
      const fac = makeFacadeTexture(v);
      const facN = makeFacadeTexture(v, true);
      this.facadeDayMaps.push(fac.map);
      this.facadeNight.push(facN.emissive ? { map: facN.map, emissive: facN.emissive } : null);
      facadeMats.push(new THREE.MeshStandardMaterial({
        map: fac.map, bumpMap: fac.bump, bumpScale: 0.15, roughness: 0.93, envMapIntensity: 0.5,
      }));
      plainMats.push(new THREE.MeshStandardMaterial({
        map: plasterTex, bumpMap: plasterTex, bumpScale: 0.15, color: plainTints[v],
        roughness: 0.94, envMapIntensity: 0.45, side: THREE.DoubleSide,
      }));
    }
    this.facadeMats = facadeMats;
    this.plainMats = plainMats;
    const roofTexA = makeRoofTexture(false);
    roofTexA.repeat.set(3, 2);
    const roofTexB = makeRoofTexture(true);
    roofTexB.repeat.set(3, 2);
    const roofMats = [
      new THREE.MeshStandardMaterial({ map: roofTexA, bumpMap: roofTexA, bumpScale: 0.2, roughness: 0.92, envMapIntensity: 0.4, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ map: roofTexB, bumpMap: roofTexB, bumpScale: 0.2, roughness: 0.92, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    ];
    this.roofMats = roofMats;

    const chimneyMats: THREE.Matrix4[] = [];
    const SINK = 1.15;
    const CH = 170;
    const chunkCount = Math.ceil((TRACK_LENGTH + 190) / CH);
    const chunkGroups: THREE.Group[] = [];
    for (let i = 0; i < chunkCount; i++) {
      const g = new THREE.Group();
      this.scene.add(g);
      chunkGroups.push(g);
      this.buildingChunks.push({ group: g, centerS: -20 + i * CH + CH / 2 });
    }
    const chunkFor = (s: number) => Math.max(0, Math.min(chunkCount - 1, Math.floor((s + 20) / CH)));
    const fr = { x: 0, z: 0, yaw: 0 };

    const addBuilding = (
      side: number, s0: number, w: number, depth: number, visH: number,
      variant: number, behind = 0, cast = true,
    ) => {
      const centerS = s0 + w / 2;
      const groundY = roadHeight(centerS);
      const lateral = side * (FACADE_LAT + behind + depth / 2);
      pathFrameAt(centerS, lateral, fr);
      const facade = facadeMats[variant];
      const plain = plainMats[variant];
      // local +X faces the street for the right-hand row (rotation.y = path yaw)
      const mats = side > 0
        ? [facade, plain, plain, plain, facade, facade]
        : [plain, facade, plain, plain, facade, facade];
      const body = new THREE.Mesh(unitBox, mats);
      body.scale.set(depth, visH + SINK, w);
      body.position.set(fr.x, groundY + (visH + SINK) / 2 - SINK, fr.z);
      body.rotation.y = fr.yaw;
      body.castShadow = cast;
      body.receiveShadow = true;
      const roofH = 1.7 + rand() * 1.5;
      const roof = new THREE.Mesh(roofGeo, [plain, roofMats[Math.floor(rand() * 2)]]);
      roof.scale.set(depth + 0.7, roofH, w + 0.45);
      roof.position.set(fr.x, groundY + visH - 0.08, fr.z);
      roof.rotation.y = fr.yaw;
      roof.castShadow = cast;
      roof.receiveShadow = true;
      chunkGroups[chunkFor(centerS)].add(body, roof);
      if (cast && rand() > 0.25) {
        const cs = centerS + (rand() - 0.5) * w * 0.55;
        pathFrameAt(cs, side * (FACADE_LAT + behind + depth / 2 + (rand() - 0.5) * depth * 0.3), fr);
        _p.set(fr.x, roadHeight(cs) + visH + roofH * 0.55, fr.z);
        _q.setFromEuler(_e.set(0, fr.yaw + (rand() - 0.5) * 0.2, 0));
        _sc.set(0.55, 1.1 + rand() * 0.5, 0.55);
        _m.compose(_p, _q, _sc);
        chimneyMats.push(_m.clone());
      }
    };

    for (const side of [-1, 1]) {
      let s = -24;
      while (s < TRACK_LENGTH + 170) {
        const w = 6.2 + rand() * 2.8;
        addBuilding(side, s, w, 4 + rand() * 2.2, 9 + rand() * 5, Math.floor(rand() * 6));
        s += w + 0.04 + rand() * 0.3;
      }
      // taller backdrop row peeking over the front roofs
      let bs = -16;
      while (bs < TRACK_LENGTH + 140) {
        const w = 8 + rand() * 5;
        addBuilding(side, bs, w, 5 + rand() * 2, 13 + rand() * 6, Math.floor(rand() * 6), 3.4 + rand() * 2.5, false);
        bs += w + 5 + rand() * 8;
      }
    }

    const chimGeo = new THREE.BoxGeometry(1, 1, 1);
    const chimMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0x9a6a52, roughness: 1 });
    const chimneys = new THREE.InstancedMesh(chimGeo, chimMat, chimneyMats.length);
    chimneyMats.forEach((m, i) => chimneys.setMatrixAt(i, m));
    chimneys.instanceMatrix.needsUpdate = true;
    chimneys.castShadow = true;
    this.scene.add(chimneys);

    this.buildChurch(plasterTex, roofMats[0]);
  }

  private buildChurch(plasterTex: THREE.Texture, slateMat: THREE.Material) {
    const s = TRACK_LENGTH + 150;
    const fr = pathFrameAt(s, -6.5);
    const gy = roadHeight(s);
    const plaster = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xe6d7ba, roughness: 0.9 });
    const group = new THREE.Group();
    group.position.set(fr.x, gy, fr.z);
    group.rotation.y = fr.yaw;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5.5, 30, 5.5), plaster);
    tower.position.set(0, 15, 0);
    group.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.4, 13, 4), slateMat);
    spire.position.set(0, 36.5, 0);
    spire.rotation.y = Math.PI / 4;
    group.add(spire);
    const clockTex = canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = "#efe6cf";
      ctx.beginPath(); ctx.arc(64, 64, 58, 0, 7); ctx.fill();
      ctx.strokeStyle = "#33291c"; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(64, 64, 56, 0, 7); ctx.stroke();
      ctx.strokeStyle = "#33291c"; ctx.lineWidth = 7; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 26); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(92, 78); ctx.stroke();
    }, true);
    const clock = new THREE.Mesh(
      new THREE.CircleGeometry(1.9, 24),
      new THREE.MeshStandardMaterial({ map: clockTex, transparent: true, roughness: 0.7 }),
    );
    clock.position.set(-2.78, 24, 0);
    clock.rotation.y = -Math.PI / 2;
    group.add(clock);
    const nave = new THREE.Mesh(new THREE.BoxGeometry(9, 11, 17), plaster);
    nave.position.set(-6, 5.5, -6);
    group.add(nave);
    const naveRoof = new THREE.Mesh(gableRoofGeometry(), [plaster, slateMat]);
    naveRoof.scale.set(10.5, 4.2, 18);
    naveRoof.rotation.y = Math.PI / 2;
    naveRoof.position.set(-6, 11, -6);
    group.add(naveRoof);
    this.scene.add(group);
  }

  private buildLamps() {
    const positions: { s: number; side: number }[] = [];
    let flip = 1;
    for (let s = 14; s < TRACK_LENGTH + 10; s += 19, flip *= -1) positions.push({ s, side: flip });
    const poleGeo = new THREE.CylinderGeometry(0.032, 0.058, 1, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x232b26, metalness: 0.72, roughness: 0.45 });
    const baseGeo = new THREE.CylinderGeometry(0.1, 0.16, 0.5, 10);
    const glassGeo = new THREE.CylinderGeometry(0.115, 0.15, 0.32, 8);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe4eadf, roughness: 0.35, metalness: 0.05,
      emissive: 0xffe9c4, emissiveIntensity: 0.12, envMapIntensity: 0.9,
    });
    this.lampGlassMat = glassMat;
    const capGeo = new THREE.ConeGeometry(0.22, 0.2, 8);
    const finGeo = new THREE.SphereGeometry(0.035, 8, 6);
    const leaf = makeLeafCardMaterial();
    const basketGeo = new THREE.PlaneGeometry(0.66, 0.52);
    const n = positions.length;
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
    const bases = new THREE.InstancedMesh(baseGeo, poleMat, n);
    const glasses = new THREE.InstancedMesh(glassGeo, glassMat, n);
    const caps = new THREE.InstancedMesh(capGeo, poleMat, n);
    const fins = new THREE.InstancedMesh(finGeo, poleMat, n);
    const baskets = new THREE.InstancedMesh(basketGeo, leaf.mat, n * 3);
    baskets.customDepthMaterial = leaf.depth;
    poles.castShadow = true;
    caps.castShadow = true;
    baskets.castShadow = true;
    const fr = { x: 0, z: 0, yaw: 0 };
    positions.forEach((lp, i) => {
      pathFrameAt(lp.s, lp.side * 2.72, fr);
      const gy = roadHeight(lp.s) + SIDEWALK_TOP;
      _q.identity();
      _p.set(fr.x, gy + 1.65, fr.z); _sc.set(1, 3.3, 1); _m.compose(_p, _q, _sc); poles.setMatrixAt(i, _m);
      _p.set(fr.x, gy + 0.25, fr.z); _sc.set(1, 1, 1); _m.compose(_p, _q, _sc); bases.setMatrixAt(i, _m);
      _p.set(fr.x, gy + 3.46, fr.z); _m.compose(_p, _q, _sc); glasses.setMatrixAt(i, _m);
      _p.set(fr.x, gy + 3.72, fr.z); _m.compose(_p, _q, _sc); caps.setMatrixAt(i, _m);
      _p.set(fr.x, gy + 3.85, fr.z); _m.compose(_p, _q, _sc); fins.setMatrixAt(i, _m);
      // hanging flower basket: three crossed leaf cards under the lantern
      pathFrameAt(lp.s, lp.side * 2.5, fr);
      for (let k = 0; k < 3; k++) {
        _p.set(fr.x, gy + 3.0, fr.z);
        _q.setFromEuler(_e.set((rand() - 0.5) * 0.35, fr.yaw + (k * Math.PI) / 3 + rand() * 0.4, 0));
        _sc.set(1, 1, 1);
        _m.compose(_p, _q, _sc);
        baskets.setMatrixAt(i * 3 + k, _m);
        baskets.setColorAt(i * 3 + k, _c.setHSL(0.26 + rand() * 0.05, 0.3, 0.45 + rand() * 0.22));
      }
      this.lampPositions.push(new THREE.Vector3(fr.x, gy + 3.46, fr.z));
    });
    [poles, bases, glasses, caps, fins, baskets].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.scene.add(m);
    });
  }

  private buildBarriers() {
    // low stone kerb wall tracing the road edge (and the pinch narrows),
    // with a pale cap — the physical boundary you scrape against
    const tex = makeStoneWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.06, roughness: 0.97, side: THREE.DoubleSide,
    });
    const capMat = new THREE.MeshStandardMaterial({
      map: tex, color: 0xbdb096, bumpMap: tex, bumpScale: 0.06, roughness: 0.95, side: THREE.DoubleSide,
    });
    const fr = { x: 0, z: 0, yaw: 0 };
    for (const side of [-1, 1]) {
      const rows = 1400;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      const capPos: number[] = [], capUv: number[] = [], capIdx: number[] = [];
      for (let i = 0; i <= rows; i++) {
        const s = -12 + (i / rows) * (TRACK_LENGTH + 24);
        const hw = halfWidthAt(s);
        const gy = roadHeight(s);
        pathFrameAt(s, side * (hw + 0.03), fr);
        pos.push(fr.x, gy - 0.05, fr.z, fr.x, gy + 0.5, fr.z);
        uv.push(s / 3.4, 0, s / 3.4, 0.5 / 1.7);
        pathFrameAt(s, side * (hw + 0.03), fr);
        capPos.push(fr.x, gy + 0.5, fr.z);
        pathFrameAt(s, side * (hw + 0.23), fr);
        capPos.push(fr.x, gy + 0.535, fr.z);
        capUv.push(s / 3.4, 0.5 / 1.7, s / 3.4, 0.5 / 1.7 + 0.12);
      }
      for (let i = 0; i < rows; i++) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        capIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const mk = (p: number[], u: number[], ix: number[], m: THREE.Material) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
        g.setIndex(ix);
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      };
      mk(pos, uv, idx, wallMat);
      mk(capPos, capUv, capIdx, capMat);
    }
  }

  private buildPlanters() {
    const spots: { s: number; side: number; sc: number }[] = [];
    for (let s = 12; s < TRACK_LENGTH + 20; s += 13 + rand() * 11) {
      spots.push({ s, side: rand() > 0.5 ? 1 : -1, sc: 0.8 + rand() * 0.55 });
    }
    const potGeo = new THREE.CylinderGeometry(0.25, 0.185, 0.4, 12);
    const potMat = new THREE.MeshStandardMaterial({ roughness: 0.92, bumpMap: makePlasterTexture(), bumpScale: 0.1 });
    const leaf = makeLeafCardMaterial();
    const folGeo = new THREE.PlaneGeometry(0.7, 0.58);
    const pots = new THREE.InstancedMesh(potGeo, potMat, spots.length);
    const fols = new THREE.InstancedMesh(folGeo, leaf.mat, spots.length * 3);
    fols.customDepthMaterial = leaf.depth;
    const fr = { x: 0, z: 0, yaw: 0 };
    spots.forEach((sp, i) => {
      pathFrameAt(sp.s, sp.side * 2.62, fr);
      const gy = roadHeight(sp.s) + SIDEWALK_TOP;
      _q.setFromEuler(_e.set(0, rand() * 3, 0));
      _p.set(fr.x, gy + 0.2 * sp.sc, fr.z); _sc.set(sp.sc, sp.sc, sp.sc);
      _m.compose(_p, _q, _sc); pots.setMatrixAt(i, _m);
      pots.setColorAt(i, _c.setHSL(0.045 + rand() * 0.025, 0.38, 0.42 + rand() * 0.14));
      for (let k = 0; k < 3; k++) {
        _p.set(fr.x, gy + 0.62 * sp.sc, fr.z);
        _q.setFromEuler(_e.set((rand() - 0.5) * 0.7, (k * Math.PI) / 3 + rand() * 0.5, (rand() - 0.5) * 0.4));
        _sc.set(sp.sc, sp.sc, sp.sc);
        _m.compose(_p, _q, _sc);
        fols.setMatrixAt(i * 3 + k, _m);
        fols.setColorAt(i * 3 + k, _c.setHSL(0.25 + rand() * 0.06, 0.32, 0.45 + rand() * 0.25));
      }
    });
    [pots, fols].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true;
      this.scene.add(m);
    });

    const crateGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
    const crateMat = new THREE.MeshStandardMaterial({ map: makeWoodTexture(), roughness: 0.95 });
    const crateCount = 46;
    const crates = new THREE.InstancedMesh(crateGeo, crateMat, crateCount);
    for (let i = 0; i < crateCount; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const s = 20 + rand() * (TRACK_LENGTH - 30);
      pathFrameAt(s, side * 2.72, fr);
      _p.set(fr.x, roadHeight(s) + SIDEWALK_TOP + 0.28, fr.z);
      _q.setFromEuler(_e.set(0, fr.yaw + rand() * 0.7, 0));
      const cs = 0.8 + rand() * 0.5;
      _sc.set(cs, cs, cs);
      _m.compose(_p, _q, _sc);
      crates.setMatrixAt(i, _m);
      crates.setColorAt(i, _c.setHSL(0.08, 0.16, 0.8 + rand() * 0.18));
    }
    crates.instanceMatrix.needsUpdate = true;
    if (crates.instanceColor) crates.instanceColor.needsUpdate = true;
    crates.castShadow = true;
    this.scene.add(crates);
  }

  private buildStreetTrees() {
    const spots: { s: number; side: number; sc: number }[] = [];
    let flip = 1;
    for (let s = 40; s < TRACK_LENGTH - 20; s += 52 + rand() * 18, flip *= -1) {
      spots.push({ s, side: flip, sc: 0.9 + rand() * 0.45 });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.07, 0.16, 3.1, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ map: makeBarkTexture(), bumpMap: makeBarkTexture(), bumpScale: 0.4, roughness: 1 });
    const branchGeo = new THREE.CylinderGeometry(0.018, 0.045, 1, 6);
    const leaf = makeLeafCardMaterial();
    const cardGeo = new THREE.PlaneGeometry(1, 1);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const branches = new THREE.InstancedMesh(branchGeo, trunkMat, spots.length * 3);
    const cards = new THREE.InstancedMesh(cardGeo, leaf.mat, spots.length * 11);
    cards.customDepthMaterial = leaf.depth;
    const fr = { x: 0, z: 0, yaw: 0 };
    const UP = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const pa = new THREE.Vector3();
    const pb = new THREE.Vector3();
    spots.forEach((sp, i) => {
      pathFrameAt(sp.s, sp.side * 2.68, fr);
      const gy = roadHeight(sp.s) + SIDEWALK_TOP;
      _p.set(fr.x, gy + 1.55 * sp.sc, fr.z);
      _q.setFromEuler(_e.set((rand() - 0.5) * 0.06, fr.yaw, (rand() - 0.5) * 0.06));
      _sc.set(sp.sc, sp.sc, sp.sc);
      _m.compose(_p, _q, _sc);
      trunks.setMatrixAt(i, _m);
      // three rising branches reaching over the road edge
      for (let b = 0; b < 3; b++) {
        pathFrameAt(sp.s, sp.side * 2.68, fr);
        pa.set(fr.x, gy + (2.4 + rand() * 0.5) * sp.sc, fr.z);
        pathFrameAt(sp.s + (rand() - 0.5) * 2.2, sp.side * (2.68 - (0.6 + rand() * 0.9)), fr);
        pb.set(fr.x, gy + (3.7 + rand() * 0.9) * sp.sc, fr.z);
        dir.subVectors(pb, pa);
        const len = dir.length();
        _q.setFromUnitVectors(UP, dir.normalize());
        _p.copy(pa).add(pb).multiplyScalar(0.5);
        _sc.set(1, len, 1);
        _m.compose(_p, _q, _sc);
        branches.setMatrixAt(i * 3 + b, _m);
      }
      // canopy of crossed leaf cards around the branch ends
      for (let j = 0; j < 11; j++) {
        pathFrameAt(sp.s + (rand() - 0.5) * 2.2, sp.side * 2.62 + (rand() - 0.5) * 1.4, fr);
        _p.set(fr.x, gy + (3.5 + rand() * 1.4) * sp.sc, fr.z);
        _q.setFromEuler(_e.set((rand() - 0.5) * 1.1, rand() * Math.PI, (rand() - 0.5) * 1.1));
        _sc.set((0.9 + rand() * 0.6) * sp.sc, (0.7 + rand() * 0.5) * sp.sc, 1);
        _m.compose(_p, _q, _sc);
        const ci = i * 11 + j;
        cards.setMatrixAt(ci, _m);
        cards.setColorAt(ci, _c.setHSL(0.24 + rand() * 0.05, 0.3, 0.42 + rand() * 0.26));
      }
    });
    [trunks, branches, cards].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = true;
      this.scene.add(m);
    });
  }

  /**
   * Low stone garden walls close to the road in long stretches — the
   * canyon-like stone corridor from the reference, with a lighter cap.
   */
  private buildGardenWalls() {
    const tex = makeStoneWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: tex, bumpMap: tex, bumpScale: 0.08, roughness: 0.97, side: THREE.DoubleSide,
    });
    const capMat = new THREE.MeshStandardMaterial({
      map: tex, color: 0xb0a48f, bumpMap: tex, bumpScale: 0.07, roughness: 0.95, side: THREE.DoubleSide,
    });
    const fr = { x: 0, z: 0, yaw: 0 };
    const segActive = (s: number, side: number) => {
      const seg = Math.floor(s / 17);
      const x = Math.sin(seg * 127.1 + side * 311.7) * 43758.5453;
      return x - Math.floor(x) > 0.36;
    };
    for (const side of [-1, 1]) {
      const lat = side * 2.42;
      const rows = 640;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const capPos: number[] = [];
      const capUv: number[] = [];
      const capIdx: number[] = [];
      const active: boolean[] = [];
      for (let i = 0; i <= rows; i++) {
        const s = -12 + (i / rows) * (TRACK_LENGTH + 24);
        active.push(segActive(s, side));
        const h = 1.28 + 0.34 * Math.sin(s * 0.11 + side * 2.1) * Math.sin(s * 0.031 + 1.7);
        pathFrameAt(s, lat, fr);
        const gy = roadHeight(s);
        pos.push(fr.x, gy - 0.06, fr.z, fr.x, gy + h, fr.z);
        uv.push(s / 4.2, 0, s / 4.2, h / 3.4);
        pathFrameAt(s, lat - side * 0.15, fr);
        capPos.push(fr.x, gy + h + 0.03, fr.z);
        pathFrameAt(s, lat + side * 0.05, fr);
        capPos.push(fr.x, gy + h + 0.03, fr.z);
        capUv.push(s / 4.2, 0, s / 4.2, 0.3);
      }
      for (let i = 0; i < rows; i++) {
        if (!active[i] || !active[i + 1]) continue;
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        capIdx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const mk = (p: number[], u: number[], ix: number[], m: THREE.Material) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
        g.setIndex(ix);
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, m);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      };
      mk(pos, uv, idx, wallMat);
      mk(capPos, capUv, capIdx, capMat);
    }
  }

  /** Dappled leaf-shadow patches drifting across the cobbles. */
  private buildDappleShadows() {
    const tex = makeDappleTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.5,
    });
    const fr = { x: 0, z: 0, yaw: 0 };
    for (let s0 = 24; s0 < TRACK_LENGTH - 24; s0 += 24 + rand() * 20) {
      const len = 12 + rand() * 9;
      const vOff = rand() * 3;
      const rows = 6;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= rows; i++) {
        const s = s0 + (i / rows) * len;
        const hw = halfWidthAt(s) * 0.95;
        pathFrameAt(s, -hw, fr); pos.push(fr.x, roadHeight(s) + 0.035, fr.z);
        pathFrameAt(s, hw, fr); pos.push(fr.x, roadHeight(s) + 0.035, fr.z);
        uv.push(0, vOff + (i / rows) * (len / 7), 1, vOff + (i / rows) * (len / 7));
      }
      for (let i = 0; i < rows; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.dappleMeshes.push(mesh);
    }
  }

  /** Ivy and hanging greenery clinging to the facades. */
  private buildIvy() {
    const clusters = 48;
    const per = 6;
    const leaf = makeLeafCardMaterial();
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geo, leaf.mat, clusters * per);
    const fr = { x: 0, z: 0, yaw: 0 };
    let idx = 0;
    for (let c = 0; c < clusters; c++) {
      const sC = 12 + rand() * (TRACK_LENGTH - 24);
      const side = rand() > 0.5 ? 1 : -1;
      const yBase = 0.7 + rand() * 3.4;
      for (let k = 0; k < per; k++) {
        const s = sC + (rand() - 0.5) * 1.7;
        pathFrameAt(s, side * 2.83, fr);
        const hgt = 0.65 + rand() * 1.25;
        _p.set(fr.x, roadHeight(s) + yBase + (rand() - 0.5) * 1.5 + hgt / 2, fr.z);
        _q.setFromEuler(_e.set((rand() - 0.5) * 0.18, fr.yaw + Math.PI / 2 + (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.22));
        _sc.set(0.5 + rand() * 0.55, hgt, 1);
        _m.compose(_p, _q, _sc);
        mesh.setMatrixAt(idx, _m);
        mesh.setColorAt(idx, _c.setHSL(0.25 + rand() * 0.06, 0.34, 0.38 + rand() * 0.24));
        idx++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private roadPatch(sCenter: number, xCenter: number, len: number, wid: number, mat: THREE.Material) {
    const rows = 5;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const fr = { x: 0, z: 0, yaw: 0 };
    for (let i = 0; i <= rows; i++) {
      const s = sCenter - len / 2 + (i / rows) * len;
      pathFrameAt(s, xCenter - wid / 2, fr);
      pos.push(fr.x, roadHeight(s) + 0.045, fr.z);
      pathFrameAt(s, xCenter + wid / 2, fr);
      pos.push(fr.x, roadHeight(s) + 0.045, fr.z);
      uv.push(0, i / rows, 1, i / rows);
    }
    for (let i = 0; i < rows; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private buildGatesAndLines() {
    const gateDefs: { s: number; fa: string; en: string; bg: string; fg: string; checker?: boolean }[] = [
      { s: 0, fa: "شروع مسابقه", en: "START · DOWNHILL", bg: "#22392e", fg: "#e9e2c8" },
      { s: 300, fa: "۳۰۰ متر", en: "300 m", bg: "#6e3a26", fg: "#f0e6d2" },
      { s: 600, fa: "۶۰۰ متر", en: "600 m", bg: "#31465e", fg: "#ece5d4" },
      { s: 900, fa: "۹۰۰ متر", en: "900 m", bg: "#4c3c50", fg: "#ede4d2" },
      { s: 1200, fa: "۱۲۰۰ متر", en: "1200 m", bg: "#2c4f47", fg: "#e9e2c8" },
      { s: 1500, fa: "خط پایان!", en: "FINISH", bg: "#22392e", fg: "#e9e2c8", checker: true },
    ];
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2a3a30, metalness: 0.65, roughness: 0.45 });
    const gateStoneTex = makeStoneWallTexture();
    const baseMat = new THREE.MeshStandardMaterial({ map: gateStoneTex, bumpMap: gateStoneTex, bumpScale: 0.3, roughness: 0.95 });
    for (const def of gateDefs) {
      const fr = pathFrameAt(def.s, 0);
      const group = new THREE.Group();
      group.position.set(fr.x, roadHeight(def.s) + SIDEWALK_TOP, fr.z);
      group.rotation.y = fr.yaw;
      for (const side of [-1, 1]) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.28, 0.6), baseMat);
        base.position.set(side * 2.55, 0.14, 0);
        group.add(base);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 4.8, 12), pillarMat);
        pillar.position.set(side * 2.55, 2.4, 0);
        pillar.castShadow = true;
        group.add(pillar);
      }
      const tex = makeBannerTexture(def.fa, def.en, def.bg, def.fg, def.checker);
      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(5.9, 0.95, 0.16),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }),
      );
      banner.position.y = 4.55;
      banner.castShadow = true;
      group.add(banner);
      this.scene.add(group);
    }
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ea, roughness: 0.8 });
    this.roadPatch(1.2, 0, 1.4, 4.4, white);
    const checkerTex = makeCheckerTexture();
    checkerTex.repeat.set(2.4, 1);
    const checkerMat = new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.8 });
    this.roadPatch(TRACK_LENGTH - 1, 0, 2.2, 4.4, checkerMat);
  }

  /** Stone ledge faces at the drops + the stone stair sections. */
  private buildDropsAndStairs() {
    const stoneTex = makeSidewalkTexture();
    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneTex, bumpScale: 0.4, roughness: 0.95 });
    const fr = { x: 0, z: 0, yaw: 0 };

    for (const d of DROPS) {
      pathFrameAt(d.s + 0.1, 0, fr);
      const topY = roadHeight(d.s - 0.3);
      const hgt = d.h + 0.4;
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(4.4, hgt, 0.45), stoneMat);
      ledge.position.set(fr.x, topY - hgt / 2 + 0.02, fr.z);
      ledge.rotation.y = fr.yaw;
      ledge.castShadow = true;
      ledge.receiveShadow = true;
      this.scene.add(ledge);
    }

    const stepGeo = new THREE.BoxGeometry(4.4, 0.17, 0.62);
    for (const st of STAIRS) {
      const n = Math.max(4, Math.round(st.len / 0.55));
      for (let i = 0; i < n; i++) {
        const si = st.s - st.len / 2 + (i + 0.5) * 0.55;
        pathFrameAt(si, 0, fr);
        const step = new THREE.Mesh(stepGeo, stoneMat);
        step.position.set(fr.x, roadHeight(si) + 0.02, fr.z);
        step.rotation.y = fr.yaw;
        step.receiveShadow = true;
        step.castShadow = true;
        this.scene.add(step);
      }
    }
  }

  private buildRampsAndPads() {
    const woodTex = makeWoodTexture();
    woodTex.repeat.set(2, 1);
    const mat = new THREE.MeshStandardMaterial({ map: woodTex, bumpMap: woodTex, bumpScale: 0.4, roughness: 0.8, side: THREE.DoubleSide });
    const W = 0.95, L = 1.9, H = 0.68;
    const A = [-W, 0, L], B = [W, 0, L], C = [W, 0, -L], D = [-W, 0, -L], E = [-W, H, -L], F = [W, H, -L];
    const tris = [
      A, B, F, A, F, E,
      D, C, F, D, F, E,
      A, D, E,
      B, F, C,
    ];
    const pos: number[] = [];
    const uv: number[] = [];
    tris.forEach((v) => {
      pos.push(v[0], v[1], v[2]);
      uv.push((v[0] + W) / (2 * W), (L - v[2]) / (2 * L));
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const fr = { x: 0, z: 0, yaw: 0 };

    RAMPS.forEach((r) => {
      pathFrameAt(r.s, r.x, fr);
      const ramp = new THREE.Mesh(geo, mat);
      ramp.position.set(fr.x, roadHeight(r.s) + 0.03, fr.z);
      ramp.rotation.order = "YXZ";
      ramp.rotation.y = fr.yaw;
      ramp.rotation.x = pitchAt(r.s);
      ramp.castShadow = true;
      ramp.receiveShadow = true;
      this.scene.add(ramp);
    });

    // wooden landing planks after ramps and drops
    const padMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
    const padGeo = new THREE.BoxGeometry(2.3, 0.09, 5.2);
    LANDING_PADS.forEach((p) => {
      pathFrameAt(p.s, p.x, fr);
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(fr.x, roadHeight(p.s) + 0.06, fr.z);
      pad.rotation.order = "YXZ";
      pad.rotation.y = fr.yaw;
      pad.rotation.x = pitchAt(p.s);
      pad.receiveShadow = true;
      pad.castShadow = true;
      this.scene.add(pad);
    });
  }

  /** Natural street obstacles: barrel clusters, crate stacks, café tables, parked bikes. */
  private buildObstacles() {
    const woodTex = makeWoodTexture();
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.9 });
    const fr = { x: 0, z: 0, yaw: 0 };

    const barrels = (s: number, x: number) => {
      const group = new THREE.Group();
      pathFrameAt(s, x, fr);
      group.position.set(fr.x, roadHeight(s) + 0.02, fr.z);
      group.rotation.y = fr.yaw;
      const cols = [0xb08a5e, 0x8494a0, 0x9a7350];
      [[-0.34, 0.1], [0.3, -0.18], [0.02, 0.42]].forEach(([ox, oz], i) => {
        const barrel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.3, 0.3, 0.88, 12),
          new THREE.MeshStandardMaterial({ map: woodTex, color: cols[i % 3], roughness: 0.82, metalness: 0.08 }),
        );
        barrel.position.set(ox, 0.44, oz);
        barrel.castShadow = true;
        barrel.receiveShadow = true;
        group.add(barrel);
        const lid = new THREE.Mesh(
          new THREE.CircleGeometry(0.285, 16),
          new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6b5138, roughness: 0.92 }),
        );
        lid.rotation.x = -Math.PI / 2;
        lid.position.set(ox, 0.885, oz);
        lid.receiveShadow = true;
        group.add(lid);
        for (const hy of [0.2, 0.68]) {
          const band = new THREE.Mesh(
            new THREE.TorusGeometry(0.305, 0.018, 6, 18),
            new THREE.MeshStandardMaterial({ color: 0x2e2a24, roughness: 0.6, metalness: 0.5 }),
          );
          band.rotation.x = Math.PI / 2;
          band.position.set(ox, hy, oz);
          group.add(band);
        }
      });
      this.scene.add(group);
      this.obstacles.push({ s, x, r: 0.78 });
    };

    const crates = (s: number, x: number) => {
      const group = new THREE.Group();
      pathFrameAt(s, x, fr);
      group.position.set(fr.x, roadHeight(s) + 0.02, fr.z);
      group.rotation.y = fr.yaw;
      const spots: [number, number, number, number][] = [
        [0, 0.3, 0, 0], [-0.55, 0.3, 0.25, 0.4], [0.1, 0.88, 0.05, 0.9],
      ];
      spots.forEach(([ox, oy, oz, ry]) => {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), woodMat);
        crate.position.set(ox, oy, oz);
        crate.rotation.y = ry;
        crate.castShadow = true;
        crate.receiveShadow = true;
        group.add(crate);
      });
      this.scene.add(group);
      this.obstacles.push({ s, x, r: 0.82 });
    };

    const cafeTable = (s: number, x: number) => {
      const group = new THREE.Group();
      pathFrameAt(s, x, fr);
      group.position.set(fr.x, roadHeight(s) + 0.02, fr.z);
      group.rotation.y = fr.yaw;
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.44, 0.44, 0.04, 18),
        new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.35 }),
      );
      top.position.y = 0.74;
      top.castShadow = true;
      group.add(top);
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.72, 8),
        new THREE.MeshStandardMaterial({ color: 0x2c2c2c, metalness: 0.6, roughness: 0.4 }),
      );
      leg.position.y = 0.37;
      group.add(leg);
      const chairMat = new THREE.MeshStandardMaterial({ color: 0x39503f, roughness: 0.7 });
      [[-0.75, 0.15, 1.2], [0.72, -0.2, -1.9]].forEach(([ox, oz, ry]) => {
        const chair = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), chairMat);
        seat.position.y = 0.46;
        chair.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.04), chairMat);
        back.position.set(0, 0.72, -0.19);
        chair.add(back);
        for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
          const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), chairMat);
          l.position.set(lx, 0.23, lz);
          chair.add(l);
        }
        chair.position.set(ox, 0, oz);
        chair.rotation.y = ry;
        chair.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
        group.add(chair);
      });
      this.scene.add(group);
      this.obstacles.push({ s, x, r: 0.85 });
    };

    const parkedBike = (s: number, x: number) => {
      const group = new THREE.Group();
      pathFrameAt(s, x, fr);
      group.position.set(fr.x, roadHeight(s) + 0.02, fr.z);
      group.rotation.order = "YXZ";
      group.rotation.y = fr.yaw;
      group.rotation.z = x > 0 ? -0.16 : 0.16;
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x2c4a6b, metalness: 0.7, roughness: 0.35 });
      const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 });
      const wheel = (z: number) => {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.026, 8, 24), tyreMat);
        w.rotation.y = Math.PI / 2;
        w.position.set(0, 0.33, z);
        w.castShadow = true;
        group.add(w);
      };
      wheel(0.45);
      wheel(-0.45);
      const V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c);
      group.add(makeRod(V(0, 0.33, -0.45), V(0, 0.72, -0.18), 0.02, frameMat, 8));
      group.add(makeRod(V(0, 0.72, -0.18), V(0, 0.78, 0.3), 0.02, frameMat, 8));
      group.add(makeRod(V(0, 0.78, 0.3), V(0, 0.33, 0.45), 0.018, frameMat, 8));
      group.add(makeRod(V(0, 0.72, -0.18), V(0, 0.33, 0.45), 0.018, frameMat, 8));
      group.add(makeRod(V(0, 0.78, 0.3), V(0, 0.92, 0.38), 0.016, frameMat, 8));
      const saddle = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), tyreMat);
      saddle.scale.set(0.55, 0.3, 1.15);
      saddle.position.set(0, 0.76, -0.2);
      group.add(saddle);
      this.scene.add(group);
      this.obstacles.push({ s, x, r: 0.55 });
    };

    barrels(120, 1.5);
    crates(262, -1.55);
    cafeTable(388, 1.45);
    barrels(522, -1.5);
    parkedBike(652, 1.62);
    crates(788, -1.45);
    cafeTable(918, 1.5);
    barrels(1058, -1.55);
    crates(1188, 1.45);
    parkedBike(1318, -1.6);
    barrels(1442, 1.35);
    barrels(1620, 1.5);
    crates(1762, -1.55);
    cafeTable(1888, 1.45);
    barrels(2022, -1.5);
    parkedBike(2152, 1.62);
    crates(2288, -1.45);
    cafeTable(2418, 1.5);
    barrels(2558, -1.55);
    crates(2688, 1.45);
    parkedBike(2818, -1.6);
    barrels(2942, 1.35);
  }

  private buildDistanceBoards() {
    const boards: [number, string][] = [
      [250, "۲۵۰ متر"], [500, "۵۰۰ متر"], [750, "۷۵۰ متر"], [1000, "۱۰۰۰ متر"], [1250, "۱۲۵۰ متر"],
      [1500, "۱۵۰۰ متر"], [1750, "۱۷۵۰ متر"], [2000, "۲۰۰۰ متر"], [2250, "۲۲۵۰ متر"], [2500, "۲۵۰۰ متر"], [2750, "۲۷۵۰ متر"],
    ];
    boards.forEach(([s, label], i) => {
      const side = i % 2 ? -1 : 1;
      const fr = pathFrameAt(s, side * 2.84);
      const ctr = pathFrameAt(s, 0);
      const gy = roadHeight(s) + SIDEWALK_TOP;
      const tex = makeSignTexture(label, "#263d33", "#e9e2c8");
      const boardMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, side: THREE.DoubleSide });
      this.boardMats.push(boardMat);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.7), boardMat);
      board.position.set(fr.x, gy + 2.3, fr.z);
      board.lookAt(ctr.x, gy + 2.3, ctr.z);
      this.scene.add(board);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.045, 2.3, 8),
        new THREE.MeshStandardMaterial({ color: 0x232a26, metalness: 0.7, roughness: 0.45 }),
      );
      pole.position.set(fr.x, gy + 1.15, fr.z);
      pole.castShadow = true;
      this.scene.add(pole);
    });
  }

  private buildClouds() {
    return; // procedural sky-shader clouds replace the sprite blobs
    const mat = new THREE.SpriteMaterial({ map: makeCloudTexture(), transparent: true, opacity: 0.8, depthWrite: false });
    for (let i = 0; i < 12; i++) {
      const fr = pathFrameAt(rand() * TRACK_LENGTH, 0);
      const sp = new THREE.Sprite(mat);
      sp.position.set(fr.x + (rand() - 0.5) * 320, roadHeight(rand() * TRACK_LENGTH) + 75 + rand() * 45, fr.z + (rand() - 0.5) * 200);
      sp.scale.set(60 + rand() * 60, 18 + rand() * 14, 1);
      this.clouds.push(sp);
      this.scene.add(sp);
    }
  }

  private buildNeonSigns() {
    const glowTex = makeGlowTexture();
    const streakTex = makeStreakTexture();
    for (let ci = 0; ci < NEON_COLORS.length; ci++) {
      const col = new THREE.Color(NEON_COLORS[ci]);
      const glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: col.clone().multiplyScalar(1.3), transparent: true, opacity: 0.45,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const streakMat = new THREE.MeshBasicMaterial({
        map: streakTex, color: col.clone().multiplyScalar(1.3), transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      });
      for (const vertical of [true, false]) {
        const tex = makeNeonSignTexture(ci, vertical);
        const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false });
        mat.color.setScalar(1.35);
        const mirrorMat = new THREE.MeshBasicMaterial({
          map: tex, alphaMap: streakTex, transparent: true, opacity: 0.38,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        });
        mirrorMat.color.setScalar(0.85);
        this.neonPool.push({ colorIdx: ci, mat, glowMat, streakMat, mirrorMat });
      }
    }
    this.scene.add(this.neonGroup);
    this.neonGroup.visible = false;
    const fr = { x: 0, z: 0, yaw: 0 };
    const frD = { x: 0, z: 0, yaw: 0 };
    const frU = { x: 0, z: 0, yaw: 0 };
    const frL = { x: 0, z: 0, yaw: 0 };
    const frR = { x: 0, z: 0, yaw: 0 };
    const signGeoV = new THREE.PlaneGeometry(0.95, 2.05);
    const signGeoH = new THREE.PlaneGeometry(2.3, 0.74);
    const streakGeo = new THREE.PlaneGeometry(1, 1);
    const bracketGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
    const bracketMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.6, metalness: 0.6 });
    const bracketMats: THREE.Matrix4[] = [];
    for (let s = 10; s < TRACK_LENGTH - 6; s += 6.5 + rand() * 4) {
      const side = rand() > 0.42 ? 1 : -1;
      const lat = side * 2.42;
      const vertical = rand() > 0.32;
      const hgt = 2.5 + rand() * 1.9;
      const y = roadHeight(s) + hgt;
      pathFrameAt(s, lat, fr);
      pathFrameAt(s + 1.4, lat, frD);
      const sign = new THREE.Mesh(vertical ? signGeoV : signGeoH, this.neonPool[0].mat);
      sign.position.set(fr.x, y, fr.z);
      sign.lookAt(frD.x, y, frD.z);
      this.neonGroup.add(sign);
      const glow = new THREE.Sprite(this.neonPool[0].glowMat);
      glow.position.set(fr.x, y, fr.z);
      if (vertical) glow.scale.set(3.4, 4.8, 1); else glow.scale.set(4.6, 2.8, 1);
      this.neonGroup.add(glow);
      // bracket rod from the facade front to the sign top edge (instanced)
      pathFrameAt(s, side * 2.92, frL);
      const topOff = vertical ? 0.95 : 0.3;
      _vA.set(frL.x, y + topOff, frL.z);
      _vB.set(fr.x, y + topOff, fr.z);
      _vC.subVectors(_vA, _vB);
      const blen = Math.max(0.05, _vC.length());
      _p.copy(_vA).add(_vB).multiplyScalar(0.5);
      _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _vC.normalize());
      _sc.set(1, 1, blen);
      _m.compose(_p, _q, _sc);
      bracketMats.push(_m.clone());
      // wet-road reflection streak stretching from the facade across the road
      let streak: THREE.Mesh | null = null;
      let baseLen = 0;
      {
        const hw = halfWidthAt(s);
        const cLat = side * (hw * 0.72 + 0.95);
        pathFrameAt(s, cLat, fr);
        pathFrameAt(s - 1.5, cLat, frU);
        pathFrameAt(s + 1.5, cLat, frD);
        pathFrameAt(s, cLat + 1.5, frL);
        pathFrameAt(s, cLat - 1.5, frR);
        const xAx = new THREE.Vector3(frD.x - frU.x, roadHeight(s + 1.5) - roadHeight(s - 1.5), frD.z - frU.z).normalize();
        const latAx = new THREE.Vector3(frL.x - frR.x, 0, frL.z - frR.z).normalize();
        const yAx = latAx.multiplyScalar(side);
        const zAx = new THREE.Vector3().crossVectors(xAx, yAx).normalize();
        const yAx2 = new THREE.Vector3().crossVectors(zAx, xAx).normalize();
        streak = new THREE.Mesh(streakGeo, this.neonPool[0].mirrorMat);
        streak.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAx, yAx2, zAx));
        baseLen = 3.4 + rand() * 1.8;
        streak.scale.set(vertical ? 1.25 : 1.9, baseLen, 1);
        // anchor the bright edge at the curb so the mirrored sign glyphs
        // stretch from the facade across the wet asphalt instead of
        // being buried inside the wall
        const brightLat = side * (hw - 0.12);
        pathFrameAt(s, brightLat - side * (baseLen / 2), fr);
        streak.position.set(fr.x, roadHeight(s) + 0.055, fr.z);
        streak.renderOrder = 3;
        this.neonGroup.add(streak);
      }
      this.neonPairs.push({ sign, glow, streak, baseLen });
    }
    const brackets = new THREE.InstancedMesh(bracketGeo, bracketMat, bracketMats.length);
    bracketMats.forEach((m, i) => brackets.setMatrixAt(i, m));
    brackets.instanceMatrix.needsUpdate = true;
    this.neonGroup.add(brackets);
    this.shuffleNeon();
  }

  private shuffleNeon() {
    if (!this.neonPool.length) return;
    const families = [[0, 1, 2], [5, 3, 1], [4, 6, 2], [7, 1, 0], [3, 5, 7], [0, 4, 5]];
    const fam = families[Math.floor(Math.random() * families.length)];
    for (const pair of this.neonPairs) {
      const inFam = this.neonPool.filter((e) => fam.includes(e.colorIdx));
      const entry = Math.random() < 0.78 && inFam.length
        ? inFam[Math.floor(Math.random() * inFam.length)]
        : this.neonPool[Math.floor(Math.random() * this.neonPool.length)];
      pair.sign.material = entry.mat;
      pair.glow.material = entry.glowMat;
      if (pair.streak) {
        pair.streak.material = entry.mirrorMat;
        pair.streak.scale.y = pair.baseLen * (0.85 + Math.random() * 0.45);
      }
    }
  }

  setTheme(theme: "day" | "night") {
    const night = theme === "night";
    // night swaps the scene environment for a neon-city equirect map so
    // the wet road reflects like a mirror; day keeps the baked sky PMREM
    if (!this.envDay && this.scene.environment) this.envDay = this.scene.environment;
    if (night) {
      if (!this.envNight) this.envNight = makeNeonEnvTexture();
      this.scene.environment = this.envNight;
    } else if (this.envDay) {
      this.scene.environment = this.envDay;
    }
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setHex(night ? 0x0d1328 : 0xe3d3ae);
    fog.density = night ? 0.0048 : 0.0038;
    const u = this.skyUniforms;
    (u.topColor.value as THREE.Color).setHex(night ? 0x04060f : 0x8fc0ec);
    (u.horizonColor.value as THREE.Color).setHex(night ? 0x1c1440 : 0xf6e3bc);
    (u.bottomColor.value as THREE.Color).setHex(night ? 0x0a0d1c : 0xcbb490);
    (u.sunColor.value as THREE.Color).setHex(night ? 0xcfe0ff : 0xffd9a0);
    (u.cloudA.value as THREE.Color).setRGB(night ? 0.10 : 0.84, night ? 0.11 : 0.87, night ? 0.16 : 0.92);
    (u.cloudB.value as THREE.Color).setRGB(night ? 0.16 : 1.05, night ? 0.15 : 1.02, night ? 0.24 : 0.97);
    u.cloudAmt.value = night ? 0.55 : 0.7;
    u.starAmt.value = night ? 1 : 0;
    this.hemi.color.setHex(night ? 0x3a4a78 : 0xcfe0ee);
    this.hemi.groundColor.setHex(night ? 0x14100e : 0x97855f);
    this.hemi.intensity = night ? 0.42 : 0.9;
    this.sun.color.setHex(night ? 0x9db8ff : 0xffd7a6);
    this.sun.intensity = night ? 1.0 : 3.2;
    for (const l of this.lampLights) {
      l.color.setHex(night ? 0xffb37a : 0xffc98c);
      l.intensity = night ? 7 : 2.2;
    }
    this.lampGlassMat.emissiveIntensity = night ? 2.6 : 0.12;
    this.roadMat.color.setHex(night ? 0x33415c : 0xffffff);
    this.roadMat.roughness = night ? 0.30 : 1.0;
    this.roadMat.envMapIntensity = night ? 1.25 : 0.65;
    this.roadMat.clearcoat = night ? 1.0 : 0.08;
    this.roadMat.clearcoatRoughness = night ? 0.22 : 0.4;
    this.puddleMat.color.setHex(night ? 0x0e1626 : 0x394144);
    this.puddleMat.envMapIntensity = night ? 2.1 : 1.8;
    this.puddleMat.opacity = night ? 0.94 : 0.88;
    this.puddleMat.roughness = night ? 0.09 : 0.05;
    this.facadeMats.forEach((m, i) => {
      const nf = this.facadeNight[i];
      if (night && nf) {
        m.map = nf.map;
        m.emissiveMap = nf.emissive;
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 1.35;
      } else {
        m.map = this.facadeDayMaps[i];
        m.emissiveMap = null;
        m.emissiveIntensity = 0;
      }
      m.needsUpdate = true;
    });
    this.plainMats.forEach((m, i) => {
      m.color.setHex(night ? NIGHT_PLAIN_TINTS[i % NIGHT_PLAIN_TINTS.length] : DAY_PLAIN_TINTS[i % DAY_PLAIN_TINTS.length]);
    });
    this.roofMats.forEach((m) => m.color.setHex(night ? 0x39415a : 0xffffff));
    this.dappleMeshes.forEach((m) => { m.visible = !night; });
    this.boardMats.forEach((m) => { m.emissiveIntensity = night ? 0.55 : 0; });
    this.neonGroup.visible = night;
    this.headlight.intensity = night ? 150 : 0;
  }

  resetRun() {
    this.runSeed++;
    this.shuffleNeon();
    this.cones.forEach((c) => {
      c.hit = false;
      c.fall = 0;
      c.group.rotation.set(c.basePitch, c.baseYaw, 0);
    });
    this.zones.forEach((z) => { z.inside = false; });
  }

  update(dt: number, playerPos: THREE.Vector3, playerS: number) {
    this.elapsed += dt;
    if (this.headlight.intensity > 0) {
      const hs = THREE.MathUtils.clamp(playerS, 0, TRACK_LENGTH);
      const hf = pathFrameAt(Math.min(TRACK_LENGTH, hs + 3), 0);
      this.headlight.position.set(playerPos.x, playerPos.y + 1.15, playerPos.z);
      this.headlightTarget.position.set(hf.x, roadHeight(Math.min(TRACK_LENGTH, hs + 3)) + 0.15, hf.z);
      this.headlightTarget.updateMatrixWorld();
    }

    for (const bc of this.buildingChunks) {
      bc.group.visible = Math.abs(playerS - bc.centerS) < 460; // pop-in buried in fog
    }

    for (const cone of this.cones) {
      if (cone.hit && cone.fall < 1) {
        cone.fall = Math.min(1, cone.fall + dt * 3.2);
        const k = 1 - Math.pow(1 - cone.fall, 3);
        cone.group.rotation.x = cone.basePitch - k * 1.35;
      }
    }

    for (const c of this.clouds) {
      c.position.x += dt * 1.1;
      if (c.position.x > 300) c.position.x = -300;
    }

    if (this.lampPositions.length) {
      const used = new Set<number>();
      this.lampLights.forEach((light) => {
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < this.lampPositions.length; i++) {
          if (used.has(i)) continue;
          const d = this.lampPositions[i].distanceToSquared(playerPos);
          if (d < bestD) { bestD = d; best = i; }
        }
        if (best >= 0) {
          used.add(best);
          light.position.copy(this.lampPositions[best]);
        }
      });
    }

    this.sky.position.set(playerPos.x, playerPos.y, playerPos.z);
    const snapS = THREE.MathUtils.clamp(playerS, 0, TRACK_LENGTH);
    const snapFr = pathFrameAt(snapS, 0);
    const snapY = roadHeight(snapS);
    _vA.set(snapFr.x, snapY, snapFr.z);
    this.sun.position.set(_vA.x - 24, _vA.y + 54, _vA.z + 18);
    this.sun.target.position.copy(_vA);
    this.sun.target.updateMatrixWorld();
    // snap the shadow frustum to whole texels so shadows stay perfectly
    // still instead of crawling as the camera travels
    const sc = this.sun.shadow.camera;
    sc.updateMatrixWorld();
    const texel = (sc.right - sc.left) / Math.max(1, this.sun.shadow.mapSize.x);
    if (texel > 0) {
      _vB.setFromMatrixColumn(sc.matrixWorld, 0);
      _vC.setFromMatrixColumn(sc.matrixWorld, 1);
      const rx = _vA.dot(_vB);
      const uy = _vA.dot(_vC);
      _vB.multiplyScalar(Math.round(rx / texel) * texel - rx);
      _vC.multiplyScalar(Math.round(uy / texel) * texel - uy);
      this.sun.position.add(_vB).add(_vC);
      this.sun.target.position.add(_vB).add(_vC);
      this.sun.target.updateMatrixWorld();
    }
  }
}
