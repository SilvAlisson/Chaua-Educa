import {TREE_WIDTH} from './forest-geometry.mjs';
import {FOREST_ART} from './forest-art-data.mjs';
import {images} from './assets.mjs';
import {drawPackedSection} from './weather-art.mjs';
import {drawTreeSnowOverlay, prewarmWinterVfx} from './winter-vfx.mjs';
import {PERF_AB_VARIANT} from './perf-ab.mjs';
import {activeProbe} from './perf-hooks.mjs';

// Snow v4 metrics: zero offscreen cap rebuilds, zero stencil clips, compact GPU draws.
export const snowCapMetrics = {
 rebuilds: 0,
 hits: 0,
 directDraws: 0,
 fullDraws: 0,
 slicedDraws: 0
};

function recordSnowFirstDraw(c, asset, details, fn) {
 const probe = activeProbe;
 if (probe?.deep && probe.currentFrame && probe.game?.state === 'playing' && !probe.firstDraws.has(asset)) {
  const op = 'winterCap.firstDrawCpu';
  const drawAt = probe.begin(op);
  fn();
  const drawCpuMs = probe.end(op, drawAt, details);
  probe.firstDraw(asset, drawCpuMs, details);
  return;
 }
 fn();
}

// Repeat complete bark bands at the same scale as the authored cap.
// A reflected pair has matching edges at every join. Tiles and patterns are
// prepared once per source image/context, never rebuilt for each tree/frame.
const barkTiles = new WeakMap();
function barkTile(image, key, sx, sy, width, height, reverse) {
 let entries = barkTiles.get(image);
 if (!entries) { entries = new Map(); barkTiles.set(image, entries); }
 if (entries.has(key)) return entries.get(key);
 const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(Math.ceil(width), height * 2);
 canvas.width = Math.ceil(width);
 canvas.height = height * 2;
 const c = canvas.getContext('2d');
 for (let row = 0; row < 2; row++) {
  const reflected = reverse ? row === 0 : row === 1;
  c.save();
  c.translate(0, row * height + (reflected ? height : 0));
  if (reflected) c.scale(1, -1);
  c.drawImage(image, sx, sy, width, height, 0, 0, canvas.width, height);
  c.restore();
 }
 const tile = {canvas, width: canvas.width, height: canvas.height, patterns: new WeakMap()};
 entries.set(key, tile);
 return tile;
}

function fillBark(c, tile, x, join, width, scale, reach, upper) {
 if (reach <= 0) return;
 let pattern = tile.patterns.get(c);
 if (!pattern) {
  pattern = c.createPattern(tile.canvas, 'repeat');
  if (!pattern) throw Error('Unable to prepare tree bark');
  tile.patterns.set(c, pattern);
 }
 c.save();
 c.translate(x, join);
 c.scale(width / tile.width, upper ? -scale : scale);
 c.fillStyle = pattern;
 // The half-pixel overlap lies underneath the unchanged cap.
 c.fillRect(0, -0.5 / scale, tile.width, (reach + 0.5) / scale);
 c.restore();
}

function livingBark(image, kind, index, f) {
 const height = 96, upper = kind === 'upper', splice = upper ? f.spliceY : f.spliceY - 1;
 return barkTile(image, kind + '-' + index, f.rect[0] + f.core[0], f.rect[1] + (upper ? splice : splice - height), f.core[1] - f.core[0], height, !upper);
}

const wetVariantCaps = new WeakMap();
function wetVariantCap(image) {
 let canvas = wetVariantCaps.get(image);
 if (canvas) return canvas;
 canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(256, 256) : document.createElement('canvas');
 canvas.width = 256;
 canvas.height = 256;
 const c = canvas.getContext('2d');
 drawPackedSection(c, 'wet', 'variants-0', 0, 0, 256, 256, 0, 0, 256, 256, {recordFirstDraw: false});
 c.globalCompositeOperation = 'destination-in';
 c.drawImage(image, 0, 0, 256, 256, 0, 0, 256, 256);
 wetVariantCaps.set(image, canvas);
 return canvas;
}

function variantBark(image, index) {
 return barkTile(image, 'variant-' + index, (index % 2) * TREE_CELL + (TREE_CELL - TREE_CORE_WIDTH) / 2, Math.floor(index / 2) * TREE_CELL + TREE_SPLICES[index] - 96, TREE_CORE_WIDTH, 96, true);
}

function snowDisabled() {
 return PERF_AB_VARIANT === 'snow-off' || PERF_AB_VARIANT === 'snow-mask-off';
}

// Caps, knots, branches and foliage retain the authored proportions.
// Snow v4 renders progressive solid accumulation without clip(), stencils, or 85MB sheets.
export function drawLivingTrunk(c, {x, y, upper = false, width = TREE_WIDTH, length = 900, variant = 0, time = 0, snow = 0, rain = 0, low = false}) {
 const kind = upper ? 'upper' : 'lower';
 const treeSnow = snowDisabled() ? 0 : Math.max(0, Math.min(1, Number.isFinite(snow) ? snow : 0));
 const fullSnow = treeSnow >= 1 - 1e-6;
 const snowImg4 = fullSnow ? images.get(`trees-${kind}-snow-04`) : null;
 const barkImage = images.get(`trees-${kind}`);
 const capImage = snowImg4 || barkImage;
 if (!capImage || !barkImage) return;

 const variantIdx = ((variant % 4) + 4) % 4;
 const f = FOREST_ART[kind][variantIdx];
 const s = width / (f.core[1] - f.core[0]);
 const sx = f.rect[0], sy = f.rect[1], cx = f.content[0], cy = f.content[1], cw = f.content[2];
 const px = x + (cx - f.anchor[0]) * s;
 const py = y + (cy - f.anchor[1]) * s;
 const coreLeft = x + (f.core[0] - f.anchor[0]) * s;
 const bark = livingBark(barkImage, kind, variantIdx, f);
 const splice = upper ? f.spliceY : f.spliceY - 1;
 // Snow icicles on upper branches may extend past bare alpha bounds.
 const snowyTipEnd = upper && treeSnow > 0 ? Math.max(f.endY, Math.min(512, f.endY + 30)) : f.endY;
 const join = y + (splice - f.anchor[1]) * s;

 if (upper) {
  const start = y - length;
  fillBark(c, bark, coreLeft, join, width, s, join - start, true);
  if (snowImg4) {
   snowCapMetrics.fullDraws++;
   recordSnowFirstDraw(c, 'winter-cap:full-upper', {kind, full: true, variant: variantIdx}, () => {
    c.drawImage(snowImg4, sx + cx, sy + splice, cw, snowyTipEnd - splice, px, join, cw * s, (snowyTipEnd - splice) * s);
   });
  } else {
   c.drawImage(barkImage, sx + cx, sy + splice, cw, snowyTipEnd - splice, px, join, cw * s, (snowyTipEnd - splice) * s);
  }
 } else {
  const end = y + length;
  fillBark(c, bark, coreLeft, join, width, s, end - join, false);
  const capTop = treeSnow > 0 ? 0 : cy;
  if (snowImg4) {
   snowCapMetrics.fullDraws++;
   recordSnowFirstDraw(c, 'winter-cap:full-lower', {kind, full: true, variant: variantIdx}, () => {
    c.drawImage(snowImg4, sx + cx, sy + capTop, cw, splice - capTop, px, y + (capTop - f.anchor[1]) * s, cw * s, (splice - capTop) * s);
   });
  } else {
   c.drawImage(barkImage, sx + cx, sy + capTop, cw, splice - capTop, px, y + (capTop - f.anchor[1]) * s, cw * s, (splice - capTop) * s);
  }
 }

 if (rain > 0) {
  c.save();
  c.globalAlpha = rain * 0.42;
  drawPackedSection(
   c,
   'wet',
   `${kind}-${variantIdx}`,
   cx,
   upper ? splice : cy,
   cw,
   (upper ? f.endY : splice) - (upper ? splice : cy),
   px,
   upper ? join : py,
   cw * s,
   ((upper ? f.endY : splice) - (upper ? splice : cy)) * s
  );
  c.restore();
 }

 // Continuous clip-free column reveal over the exposed branch surface only.
 if (treeSnow > 0 && !snowImg4) {
  const overlay = images.get(`trees-${kind}-overlay-04`);
  if (overlay) {
   const top = upper ? splice : 0;
   const bottom = upper ? snowyTipEnd : splice;
   const sourceH = bottom - top;
   const destY = upper ? join : y - f.anchor[1] * s;
   const cols = low ? 4 : 8;
   snowCapMetrics.directDraws++;
   recordSnowFirstDraw(c, `winter-cap:overlay-${kind}`, {kind, full: false, variant: variantIdx}, () => {
    const drawn = drawTreeSnowOverlay(c, overlay, sx + cx, sy + top, cw, sourceH, px, destY, cw * s, sourceH * s, treeSnow, variantIdx, cols);
    snowCapMetrics.slicedDraws += drawn;
   });
  }
 }
}

// Four transparent 256 px cells. The cap and bark core use the same
// center and scale across variants, regardless of moss or leaf overhang.
const TREE_CELL = 256;
const TREE_CAP_Y = 8;
const TREE_CORE_WIDTH = 128;
const TREE_VARIANT_INDEX = Object.freeze({rot: 0, hollow: 1, moss: 2, vine: 3});
const TREE_SPLICES = [181, 180, 180, 182];

export function drawTreeVariant(c, x, y, upper, kind, breakAge, snow = 0, rain = 0, time = 0, visibleReach = 1000, low = false) {
 const image = images.get('tree-variants');
 const index = TREE_VARIANT_INDEX[kind] ?? -1;
 if (!image || index < 0) return;

 const sx = (index % 2) * TREE_CELL;
 const sy = Math.floor(index / 2) * TREE_CELL;
 const scale = TREE_WIDTH / TREE_CORE_WIDTH;
 const splice = TREE_SPLICES[index];
 const join = (splice - TREE_CAP_Y) * scale;
 const left = -TREE_CELL * scale / 2;

 const treeSnow = snowDisabled() || upper || breakAge !== undefined
  ? 0
  : Math.max(0, Math.min(1, Number.isFinite(snow) ? snow : 0));
 const fullSnow = treeSnow >= 1 - 1e-6;
 const snowImage = treeSnow > 0 ? images.get('tree-variants-snow') : null;

 c.save();
 c.translate(x, y);
 if (upper) c.scale(1, -1);
 if (breakAge === undefined || breakAge < 0.055) {
  const reach = Math.max(join, Math.min(1000, Number.isFinite(visibleReach) ? visibleReach : 1000));
  fillBark(c, variantBark(image, index), -TREE_WIDTH / 2, join, TREE_WIDTH, scale, reach - join, false);

  if (fullSnow && snowImage) {
   snowCapMetrics.fullDraws++;
   recordSnowFirstDraw(c, 'winter-cap:full-special', {kind: 'special', full: true, variant: index}, () => {
    c.drawImage(snowImage, sx, sy, TREE_CELL, splice, left, -TREE_CAP_Y * scale, TREE_CELL * scale, splice * scale);
   });
  } else {
   c.drawImage(image, sx, sy + TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y, left, 0, TREE_CELL * scale, join);
  }

  if (rain > 0 && breakAge === undefined) {
   c.save();
   c.globalAlpha = rain * 0.42;
   if (index === 0) c.drawImage(wetVariantCap(image), 0, TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y, left, 0, TREE_CELL * scale, join);
   else drawPackedSection(c, 'wet', `variants-${index}`, 0, TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y, left, 0, TREE_CELL * scale, join);
   c.restore();
  }

  if (treeSnow > 0 && !fullSnow && snowImage) {
   const cols = low ? 4 : 8;
   snowCapMetrics.directDraws++;
   recordSnowFirstDraw(c, 'winter-cap:overlay-special', {kind: 'special', full: false, variant: index}, () => {
    const drawn = drawTreeSnowOverlay(c, snowImage, sx, sy, TREE_CELL, splice, left, -TREE_CAP_Y * scale, TREE_CELL * scale, splice * scale, treeSnow, index, cols);
    snowCapMetrics.slicedDraws += drawn;
   });
  }

  if (breakAge !== undefined) {
   c.beginPath();
   c.moveTo(-9, 6);
   c.lineTo(2, 23);
   c.lineTo(-5, 39);
   c.lineTo(11, 57);
   c.lineTo(2, 83);
   c.strokeStyle = '#2b180e';
   c.lineWidth = 3.5;
   c.stroke();

   c.beginPath();
   c.moveTo(2, 23);
   c.lineTo(-14, 30);
   c.lineTo(-22, 38);
   c.moveTo(-5, 39);
   c.lineTo(12, 44);
   c.lineTo(21, 56);
   c.moveTo(11, 57);
   c.lineTo(-3, 69);
   c.strokeStyle = '#3e2723';
   c.lineWidth = 1.8;
   c.stroke();

   c.beginPath();
   c.moveTo(-8, 8);
   c.lineTo(3, 24);
   c.lineTo(-4, 40);
   c.lineTo(12, 58);
   c.strokeStyle = '#8d6e63';
   c.lineWidth = 1;
   c.stroke();
  }
 } else {
  const elapsed = breakAge - 0.055;
  c.globalAlpha *= Math.max(0, 1 - elapsed / 0.26);
  const edges = [-TREE_CELL * scale / 2, -19, 19, TREE_CELL * scale / 2];
  for (let i = 0; i < 3; i++) {
   const direction = i - 1;
   const l = edges[i], r = edges[i + 1], center = (l + r) / 2;
   const fall = elapsed * 100 + 700 * elapsed * elapsed;
   c.save();
   c.translate(center + direction * elapsed * 115, join / 2 + (upper ? -fall : fall));
   c.rotate(direction * elapsed * 2);
   c.translate(-center, -join / 2);
   c.beginPath();
   c.moveTo(l, 0); c.lineTo(r, 0);
   c.lineTo(r + (i < 2 ? 6 : 0), join * 0.3);
   c.lineTo(r - (i < 2 ? 4 : 0), join * 0.65); c.lineTo(r, join);
   c.lineTo(l, join); c.lineTo(l - (i > 0 ? 4 : 0), join * 0.65);
   c.lineTo(l + (i > 0 ? 6 : 0), join * 0.3); c.closePath(); c.clip();
   c.drawImage(image, sx, sy + TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y, left, 0, TREE_CELL * scale, join);
   c.restore();
  }

  const isRot = kind === 'rot';
  const colors = isRot
   ? ['#2a180e', '#452b1a', '#6d4c33', '#3d522f', '#1f130b']
   : ['#3e2723', '#5d4037', '#8d6e63', '#a1887f', '#d7ccc8'];

  if (elapsed < 0.16) {
   const dustAlpha = (1 - elapsed / 0.16) * 0.30;
   c.save();
   c.globalAlpha *= dustAlpha;
   c.fillStyle = isRot ? '#4a3b30' : '#8d7b68';
   for (let d = 0; d < 3; d++) {
    const dr = 6 + d * 5 + elapsed * 50;
    const dx = (-8 + d * 8) * (1 + elapsed * 1.5);
    const dy = (upper ? -1 : 1) * (28 + d * 9 + elapsed * 18);
    c.beginPath();
    c.arc(dx, dy, dr, 0, Math.PI * 2);
    c.fill();
   }
   c.restore();
  }

  for (let i = 0; i < 15; i++) {
   const dir = i % 2 === 0 ? 1 : -1;
   const speedX = 42 + (i * 23) % 78;
   const speedY = -28 + (i * 31) % 82;
   const gravity = 720;
   const chipX = dir * speedX * elapsed;
   const chipY = (upper ? -1 : 1) * (speedY * elapsed + gravity * elapsed * elapsed);
   const spin = dir * (4.5 + (i % 4) * 2.8) * elapsed;
   const len = 7 + (i % 5) * 3.2;
   const thick = 2.2 + (i % 3) * 1.2;
   const ox = -14 + (i * 13) % 28;
   const oy = 18 + (i * 17) % 52;

   c.save();
   c.translate(ox + chipX, oy + chipY);
   c.rotate(spin);
   c.fillStyle = colors[i % colors.length];
   c.beginPath();
   c.moveTo(-thick / 2, 0);
   c.lineTo(0, -len / 2);
   c.lineTo(thick / 2, 0);
   c.lineTo(0, len / 2);
   c.closePath();
   c.fill();
   c.restore();
  }
 }
 c.restore();
}

export function drawRefugeTree(c, r, support, time = 0, width = 215, footX = 7, snow = 0, rain = 0) {
 const f = FOREST_ART.lower[3], s = width / (f.core[1] - f.core[0]);
 const perch = f.perch;
 const rootX = r.x + footX - (perch[0] - f.anchor[0]) * s;
 const top = support - 4 - (perch[1] - f.anchor[1]) * s;
 drawLivingTrunk(c, {x: rootX, y: top, width, length: 900, variant: 3, time, snow, rain});
}

export function prepareTreeWeather(context) {
 const warmPattern = pattern => {
  if (!context || !pattern) return;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 0.004;
  context.fillStyle = pattern;
  context.fillRect(0, 0, 1, 1);
  context.restore();
 };
 const warmOverlay = key => {
  const img = images.get(key);
  if (!context || !img) return;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 0.004;
  context.drawImage(img, 0, 0, 4, 4, 0, 0, 2, 2);
  context.restore();
 };
 for (const kind of ['lower', 'upper']) {
  const image = images.get('trees-' + kind);
  if (image) FOREST_ART[kind].forEach((f, index) => {
   const tile = livingBark(image, kind, index, f);
   if (context) {
    const pattern = context.createPattern(tile.canvas, 'repeat');
    tile.patterns.set(context, pattern);
    warmPattern(pattern);
   }
  });
  warmOverlay(`trees-${kind}-overlay-04`);
  warmOverlay(`trees-${kind}-snow-04`);
 }
 const image = images.get('tree-variants');
 if (image) wetVariantCap(image);
 if (image) for (let index = 0; index < 4; index++) {
  const tile = variantBark(image, index);
  if (context) {
   const pattern = context.createPattern(tile.canvas, 'repeat');
   tile.patterns.set(context, pattern);
   warmPattern(pattern);
  }
 }
 warmOverlay('tree-variants-snow');
 prewarmWinterVfx(context);
}
