import {PERF_AB_VARIANT} from './perf-ab.mjs';

// Brand-new Snow System v4:
// - Single compact 256x160 procedural SnowAtlas (0.16 MB VRAM), baked once.
// - Constellation-batched snowfall: ~11-16 drawImage calls/frame instead of 128+.
// - Clip-free harmonic column crop for continuous tree snow growth (0 -> 100%).
// - Surface frost & contact stamps shared from the same GPU atlas (0 vector strokes).
const clamp01 = v => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const wrap = (v, span) => ((v % span) + span) % span;
const TAU = Math.PI * 2;

export const SNOW_ATLAS_WIDTH = 256;
export const SNOW_ATLAS_HEIGHT = 160;
export const SNOW_ATLAS_BYTES = SNOW_ATLAS_WIDTH * SNOW_ATLAS_HEIGHT * 4;

// Normalized UV bounds inside the 256x160 SnowAtlas.
export const SNOW_ATLAS_RECTS = Object.freeze({
 contactGlint: Object.freeze([128, 128, 16, 16]),
 animalFrost: Object.freeze([144, 128, 32, 16])
});

let snowAtlas = null;

function paintSoftFlake(sc, cx, cy, r, coreColor = '#ffffff', haloColor = 'rgba(220,242,255,0)') {
 if (r >= 2.2 && typeof sc.createRadialGradient === 'function') {
  const g = sc.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.45);
  g.addColorStop(0, coreColor);
  g.addColorStop(0.55, 'rgba(244,251,255,0.82)');
  g.addColorStop(1, haloColor);
  sc.fillStyle = g;
  sc.beginPath();
  sc.arc(cx, cy, r * 1.45, 0, TAU);
  sc.fill();
  return;
 }
 sc.fillStyle = coreColor;
 sc.beginPath();
 sc.arc(cx, cy, r, 0, TAU);
 sc.fill();
}

export function getSnowAtlas() {
 if (snowAtlas) return snowAtlas;
 if (typeof document === 'undefined') return null;
 const canvas = document.createElement('canvas');
 canvas.width = SNOW_ATLAS_WIDTH;
 canvas.height = SNOW_ATLAS_HEIGHT;
 const sc = canvas.getContext('2d');
 if (!sc) return null;

 // Row 0 (y=0..63): 4x 64x64 far atmospheric snow constellations (7 soft flakes each).
 for (let cell = 0; cell < 4; cell++) {
  const ox = cell * 64;
  for (let i = 0; i < 7; i++) {
   const h1 = ((i + 1) * 37 + cell * 19) % 47;
   const h2 = ((i + 1) * 29 + cell * 43) % 47;
   const fx = ox + 8 + h1;
   const fy = 8 + h2;
   const radius = 1.0 + (i % 3) * 0.35;
   sc.globalAlpha = i % 2 === 0 ? 0.85 : 0.62;
   paintSoftFlake(sc, fx, fy, radius, '#eef9ff');
  }
 }

 // Row 1 (y=64..127): 4x 64x64 mid-ground clay snowflakes (6 varied flakes each).
 for (let cell = 0; cell < 4; cell++) {
  const ox = cell * 64;
  for (let i = 0; i < 6; i++) {
   const h1 = ((i + 2) * 41 + cell * 23) % 46;
   const h2 = ((i + 1) * 53 + cell * 17) % 46;
   const fx = ox + 9 + h1;
   const fy = 64 + 9 + h2;
   const radius = 1.55 + (i % 3) * 0.45;
   sc.globalAlpha = 0.94;
   paintSoftFlake(sc, fx, fy, radius, '#ffffff');
  }
 }

 // Row 2 (y=128..159):
 // - 0..31 & 32..63 (32x32): 2 large foreground soft hero flakes.
 sc.globalAlpha = 1;
 paintSoftFlake(sc, 16, 144, 3.1, '#ffffff');
 paintSoftFlake(sc, 48, 144, 3.7, '#ffffff');

 // - 64..95 & 96..127 (32x32): 2 four-point frost crystal stars.
 for (let s = 0; s < 2; s++) {
  const cx = 80 + s * 32;
  const cy = 144;
  const arm = s === 0 ? 5.8 : 7.0;
  sc.strokeStyle = '#f5fcff';
  sc.lineWidth = 1.8;
  sc.lineCap = 'round';
  sc.beginPath();
  sc.moveTo(cx - arm, cy);
  sc.lineTo(cx + arm, cy);
  sc.moveTo(cx, cy - arm);
  sc.lineTo(cx, cy + arm);
  sc.stroke();
  paintSoftFlake(sc, cx, cy, 1.8, '#ffffff');
 }

 // - 128..143, 128..143 (16x16): contact ice glint crystal (#eaf8fb).
 paintSoftFlake(sc, 136, 136, 3.2, '#eaf8fb', 'rgba(234,248,251,0)');

 // - 144..175, 128..143 (32x16): tapered curved frost coat for AnimalWeather.
 sc.strokeStyle = '#e8f4f8';
 sc.lineWidth = 3.2;
 sc.lineCap = 'round';
 sc.beginPath();
 sc.moveTo(148, 139);
 sc.quadraticCurveTo(160, 132, 172, 139);
 sc.stroke();

 snowAtlas = canvas;
 return snowAtlas;
}

function isFullSurfaceViewport(c, w, h) {
 if (typeof document === 'undefined' || !c?.canvas || typeof c.getTransform !== 'function') return false;
 const m = c.getTransform();
 return m.b === 0 && m.c === 0 && Math.abs(m.e) <= 1 && Math.abs(m.f) <= 1 &&
  Math.abs(w * m.a - c.canvas.width) <= 2 && Math.abs(h * m.d - c.canvas.height) <= 2;
}

export function prewarmWinterVfx(c) {
 const atlas = getSnowAtlas();
 if (!c || !atlas || typeof c.drawImage !== 'function') return;
 c.save();
 c.setTransform(1, 0, 0, 1, 0, 0);
 c.globalAlpha = 0.004;
 c.drawImage(atlas, 0, 0, 4, 4, 0, 0, 2, 2);
 c.restore();
}

export function snowSystemMetrics() {
 return {
  atlasWidth: SNOW_ATLAS_WIDTH,
  atlasHeight: SNOW_ATLAS_HEIGHT,
  atlasBytes: snowAtlas ? SNOW_ATLAS_BYTES : 0
 };
}

function snowfallDisabled() {
 return PERF_AB_VARIANT === 'snow-off' || PERF_AB_VARIANT === 'snow-flakes-off';
}

export function drawSnowfall(c, w, h, time, intensity, reduced = false, low = false, wind = 0, foreground = false, motion = null) {
 const amount = clamp01(intensity);
 if (amount <= 0.012 || reduced || w <= 0 || h <= 0 || snowfallDisabled()) return;
 const windTravel = motion?.wind ?? time * wind;
 const atlas = typeof c.drawImage === 'function' ? getSnowAtlas() : null;
 const needClip = !atlas || !isFullSurfaceViewport(c, w, h);

 c.save();
 if (needClip) {
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
 }

 if (atlas) {
  if (!foreground) {
   const wide = w > 1050;
   const farCount = low ? 2 : (wide ? 6 : 5);
   const midCount = low ? 3 : (wide ? 7 : 6);
   const pad = 96;
   const spanW = w + pad;
   const spanH = h + pad;

   c.globalAlpha = Math.min(0.64, amount * 0.56);
   for (let i = 0; i < farCount; i++) {
    const seed = (i + 1) * 193.71;
    const sway = Math.sin(time * 0.52 + i * 1.83) * 12;
    const x = wrap(seed + windTravel * 11 + time * 3.5 + sway, spanW) - 72;
    const y = wrap(seed * 0.67 + time * (34 + (i % 3) * 7), spanH) - 72;
    c.drawImage(atlas, (i & 3) * 64, 0, 64, 64, x, y, 88, 88);
   }

   c.globalAlpha = Math.min(0.92, amount * 0.85);
   for (let i = 0; i < midCount; i++) {
    const seed = (i + 1) * 167.93 + 47.1;
    const sway = Math.sin(time * 0.78 + i * 2.17) * 10;
    const x = wrap(seed + windTravel * 19 + time * 5.5 + sway, spanW) - 72;
    const y = wrap(seed * 0.89 + time * (66 + (i % 3) * 11), spanH) - 72;
    c.drawImage(atlas, (i & 3) * 64, 64, 64, 64, x, y, 84, 84);
   }
  } else {
   const heroCount = low ? 2 : 4;
   const pad = 48;
   const spanW = w + pad;
   const spanH = h + pad;

   c.globalAlpha = Math.min(0.94, amount * 0.88);
   for (let i = 0; i < heroCount; i++) {
    const seed = (i + 1) * 227.39;
    const sway = Math.sin(time * 0.94 + seed) * 6;
    const x = wrap(seed * 1.43 + windTravel * 23 + time * 7 + sway, spanW) - 24;
    const y = wrap(seed * 0.91 + time * (98 + i * 14), spanH) - 24;
    const size = i % 2 === 0 ? 11 : 13;
    c.drawImage(atlas, (i & 1) * 32, 128, 32, 32, x - size * 0.5, y - size * 0.5, size, size);
   }
   if (!low) {
    c.globalAlpha = amount * 0.62;
    for (let i = 0; i < 2; i++) {
     const seed = (i + 1) * 241.73;
     const x = wrap(seed * 2.17 + windTravel * 19 + time * 6 + Math.sin(time * 0.6 + i) * 7, spanW) - 24;
     const y = wrap(seed * 3.41 + time * (95 + i * 19), spanH) - 24;
     c.drawImage(atlas, 64 + i * 32, 128, 32, 32, x - 7, y - 7, 14, 14);
    }
   }
  }
  c.restore();
  return;
 }

 // Headless / mock fallback for pure Node deterministic assertions without DOM.
 const layers = foreground
  ? (low ? [{depth: 1, count: 4}] : [{depth: 1, count: 12}])
  : (low ? [{depth: 0.35, count: 10}, {depth: 0.70, count: 10}] : [{depth: 0.35, count: 28}, {depth: 0.70, count: 32}]);
 for (const {depth, count} of layers) {
  c.globalAlpha = Math.min(0.95, amount * (foreground ? 0.88 : 0.66 + depth * 0.25));
  c.fillStyle = '#ffffff';
  c.beginPath();
  for (let i = 0; i < count; i++) {
   const seed = (i + 1) * 137.71 + depth * 191.43;
   const velocity = 28 + depth * 74 + (i % 5) * 7;
   const y = wrap(seed * 17.31 + time * velocity, h + 60) - 30;
   const sway = Math.sin(time * (0.54 + depth * 0.42) + seed) * ((1 - depth) * 12 + 4);
   const x = wrap(seed * 29.17 + windTravel * 21 + time * depth * 4 + sway, w + 60) - 30;
   const radius = (foreground ? 1.45 : 0.95) + depth * (foreground ? 1.65 : 1.5) + (i % 3) * 0.12;
   c.moveTo(x + radius, y);
   c.arc(x, y, radius, 0, TAU);
  }
  c.fill();
 }
 c.restore();
}

// Smooth harmonic organic progression curve: snow settles across ridges/crests
// continuously from 0 -> 1 without discrete pops, Path2D allocations, or clip().
export function snowRevealHeight(intensity, column = 0, columns = 8, variant = 0) {
 const amount = clamp01(intensity);
 if (amount <= 0) return 0;
 if (amount >= 1) return 1;
 const count = Math.max(1, columns);
 const u = (column + 0.5) / count;
 const waveA = 0.5 - 0.5 * Math.cos(u * TAU + variant * 1.15);
 const waveB = 0.5 - 0.5 * Math.sin(u * Math.PI * 3 + variant * 2.05);
 const delay = 0.09 * waveA + 0.05 * waveB;
 const progress = 1 - Math.pow(1 - amount, 1.55);
 return clamp01((progress - delay) / (1 - delay));
}

function deviceTransformAxis(c) {
 if (typeof c.getTransform !== 'function') return null;
 const m = c.getTransform();
 if (!m || m.b !== 0 || m.c !== 0 || !Number.isFinite(m.a) || !Number.isFinite(m.d) || m.a === 0 || m.d === 0) return null;
 return m;
}

function snapInteriorPoint(offset, scale, minLocal, spanLocal, targetLocal) {
 const a = offset + scale * minLocal;
 const b = offset + scale * (minLocal + spanLocal);
 const lo = Math.min(a, b);
 const hi = Math.max(a, b);
 const snapped = Math.max(lo, Math.min(hi, Math.round(offset + scale * targetLocal)));
 return (snapped - offset) / scale;
}

// Pure clip-free direct column blit from the immutable snow overlay atlas.
// At 100%, draws in 1 call; partially covered trees merge shared dome height
// and snap internal boundaries to device pixels to prevent hairline seams.
export function drawTreeSnowOverlay(c, image, sx, sy, sw, sh, dx, dy, dw, dh, intensity, variant = 0, columns = 8) {
 const amount = clamp01(intensity);
 if (
  amount <= 0.004 ||
  !image ||
  sw <= 0 ||
  sh <= 0 ||
  dw <= 0 ||
  dh <= 0 ||
  PERF_AB_VARIANT === 'snow-off' ||
  PERF_AB_VARIANT === 'snow-mask-off'
 ) return 0;
 if (amount >= 1 - 1e-6) {
  c.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
  return 1;
 }
 const count = Math.max(1, Math.floor(columns));
 const heights = new Array(count);
 let minH = sh;
 let maxH = 0;
 for (let i = 0; i < count; i++) {
  const reach = snowRevealHeight(amount, i, count, variant);
  const colH = reach <= 0 ? 0 : Math.min(sh, Math.max(1, Math.round(sh * reach)));
  heights[i] = colH;
  if (colH < minH) minH = colH;
  if (colH > maxH) maxH = colH;
 }
 if (maxH <= 0) return 0;
 if (minH === maxH) {
  const fullSrcH = Math.min(sh, minH);
  c.drawImage(image, sx, sy, sw, fullSrcH, dx, dy, dw, (fullSrcH / sh) * dh);
  return 1;
 }

 const m = deviceTransformAxis(c);
 let draws = 0;
 let baseSrcH = 0;
 let baseDstH = 0;
 if (minH > 0) {
  const targetY = dy + (minH / sh) * dh;
  const splitY = m ? snapInteriorPoint(m.f, m.d, dy, dh, targetY) : targetY;
  baseDstH = Math.max(0, splitY - dy);
  baseSrcH = Math.max(0, Math.min(sh, (baseDstH / dh) * sh));
  if (baseSrcH > 0.01 && baseDstH > 0.01) {
   c.drawImage(image, sx, sy, sw, baseSrcH, dx, dy, dw, baseDstH);
   draws++;
  } else {
   baseSrcH = 0;
   baseDstH = 0;
  }
 }

 let i = 0;
 while (i < count) {
  const colH = heights[i];
  let end = i + 1;
  while (end < count && heights[end] === colH) end++;
  if (colH > minH) {
   const lx0 = i === 0 ? dx : (m ? snapInteriorPoint(m.e, m.a, dx, dw, dx + (i / count) * dw) : dx + (i / count) * dw);
   const lx1 = end === count ? dx + dw : (m ? snapInteriorPoint(m.e, m.a, dx, dw, dx + (end / count) * dw) : dx + (end / count) * dw);
   const dstW = lx1 - lx0;
   const srcX0 = ((lx0 - dx) / dw) * sw;
   const srcW = (dstW / dw) * sw;
   const srcH = colH - baseSrcH;
   const dstH = (srcH / sh) * dh;
   if (dstW > 0.01 && srcW > 0.01 && srcH > 0.01 && dstH > 0.01) {
    c.drawImage(image, sx + srcX0, sy + baseSrcH, srcW, srcH, lx0, dy + baseDstH, dstW, dstH);
    draws++;
   }
  }
  i = end;
 }
 return draws;
}

// Compact branch contact sparkles/falling crystals sharing SnowAtlas.
export function drawSnowContact(c, x, y, intensity, time, seed = 0, reduced = false, low = false, falling = false) {
 const snow = clamp01(intensity);
 if (snow <= 0.15 || reduced || snowfallDisabled()) return;
 const count = low ? 1 : 2;
 const atlas = typeof c.drawImage === 'function' ? getSnowAtlas() : null;
 c.save();
 c.globalAlpha = Math.min(0.9, 0.52 + (snow - 0.15) * 0.44);
 if (atlas) {
  for (let i = 0; i < count; i++) {
   const phase = wrap(time * 0.25 + seed * 0.19 + i * 0.43, 1);
   const sx = x + (i - (count - 1) * 0.5) * 18 + Math.sin(phase * TAU) * 2;
   const sy = falling ? y + phase * 15 : y - 2 - Math.sin(phase * Math.PI) * 3;
   const size = (4.2 + (i % 2) * 1.2) * (0.75 + snow * 0.25);
   c.drawImage(atlas, 128, 128, 16, 16, sx - size * 0.5, sy - size * 0.5, size, size);
  }
  c.restore();
  return;
 }
 c.fillStyle = '#eaf8fb';
 c.beginPath();
 for (let i = 0; i < count; i++) {
  const phase = wrap(time * 0.25 + seed * 0.19 + i * 0.43, 1);
  const sx = x + (i - (count - 1) * 0.5) * 18 + Math.sin(phase * TAU) * 2;
  const sy = falling ? y + phase * 15 : y - 2 - Math.sin(phase * Math.PI) * 3;
  const r = (1.25 + (i % 2) * 0.45) * (0.7 + snow * 0.3);
  c.moveTo(sx + r, sy);
  c.arc(sx, sy, r, 0, TAU);
 }
 c.fill();
 c.restore();
}

const BREATH_PROFILES = Object.freeze({
 chaua: Object.freeze({period: 2.85, duration: 0.34, speedX: 18, liftY: -9, offset: 0, sizeMultiplier: 0.90}),
 snake: Object.freeze({period: 3.65, duration: 0.28, speedX: 13, liftY: -8, offset: 0.83, sizeMultiplier: 0.74}),
 hawk: Object.freeze({period: 4.15, duration: 0.23, speedX: 21, liftY: -7, offset: 1.71, sizeMultiplier: 0.72})
});

export function winterBreathSettings(kind, snow, time, {reduced = false, low = false, activity = 0, seed = 0} = {}) {
 const cfg = BREATH_PROFILES[kind];
 const cold = clamp01(snow);
 const motion = clamp01(activity);
 if (!cfg || !Number.isFinite(time) || cold <= 0.18 || reduced || motion > 0.88 || PERF_AB_VARIANT === 'snow-off') return null;
 const period = cfg.period * (low ? 1.22 : 1);
 const shifted = time + cfg.offset + (Number.isFinite(seed) ? seed * 0.017 : 0);
 const phase = wrap(shifted / period, 1);
 if (phase >= cfg.duration) return null;
 const strength = Math.min(0.68, (cold - 0.18) / 0.82 * 0.56) * (1 - motion * 0.68) * (low ? 0.75 : 1);
 if (strength <= 0.015) return null;
 return {
  strength,
  time: shifted,
  period,
  duration: cfg.duration,
  speedX: cfg.speedX,
  liftY: cfg.liftY,
  puffs: low ? 1 : 2,
  sizeMultiplier: cfg.sizeMultiplier
 };
}
