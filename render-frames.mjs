// Astral Age Sprint — frame renderer (original work, written for this entry).
// Renders 45 s of vertical 480x854 video, 24 fps, as raw RGB24 frames on stdout.
// Pipe into ffmpeg: node render-frames.mjs | ffmpeg -f rawvideo -pix_fmt rgb24 -s 480x854 -r 24 -i - ...
// No libraries, no network, no borrowed art: every pixel is computed here.
const W = 480, H = 854, FPS = 24, DUR = 45;
const buf = new Uint8ClampedArray(W * H * 3);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
// Deterministic pseudo-random so every run makes the same video.
let seed = 1337;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// ---- pixel helpers (additive glow writes) ----
function addPx(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  buf[i] = clamp(buf[i] + r * a, 0, 255);
  buf[i + 1] = clamp(buf[i + 1] + g * a, 0, 255);
  buf[i + 2] = clamp(buf[i + 2] + b * a, 0, 255);
}
function setPx(x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
}
// Soft radial glow disc, additive.
function glow(cx, cy, rad, r, g, b, strength) {
  const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rad, dy = (y - cy) / rad;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 1) continue;
      const f = (1 - d2) * (1 - d2) * strength;
      addPx(x, y, r, g, b, f);
    }
  }
}
// Bresenham line with soft alpha.
function line(x0, y0, x1, y1, r, g, b, a) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    addPx(x, y, r, g, b, a);
    addPx(x + 1, y, r, g, b, a * 0.4);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}
// Scanline polygon fill (points: [[x,y],...]).
function fillPoly(pts, r, g, b) {
  let minY = H, maxY = 0;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  minY = Math.max(0, Math.floor(minY)); maxY = Math.min(H - 1, Math.ceil(maxY));
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      if ((a[1] <= y && c[1] > y) || (c[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (c[1] - a[1])) * (c[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k])), x1 = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = x0; x <= x1; x++) setPx(x, y, r, g, b);
    }
  }
}
function circle(cx, cy, rad, r, g, b, a) {
  const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(W - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(H - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= rad * rad) addPx(x, y, r, g, b, a);
    }
  }
}
function ring(cx, cy, rad, thick, r, g, b, a) {
  const steps = Math.max(48, Math.floor(rad * 1.2));
  for (let i = 0; i < steps; i++) {
    const t0 = (i / steps) * Math.PI * 2, t1 = ((i + 1) / steps) * Math.PI * 2;
    line(Math.round(cx + Math.cos(t0) * rad), Math.round(cy + Math.sin(t0) * rad),
      Math.round(cx + Math.cos(t1) * rad), Math.round(cy + Math.sin(t1) * rad), r, g, b, a);
  }
}

// ---- scene data ----
const PALETTES = [
  { sky: [[0, 26, 11, 46], [0.45, 75, 29, 110], [0.75, 166, 61, 122], [1, 255, 154, 92]], accent: [127, 243, 255] },
  { sky: [[0, 6, 42, 51], [0.5, 15, 90, 102], [0.8, 107, 63, 160], [1, 255, 190, 110]], accent: [255, 217, 127] },
  { sky: [[0, 10, 6, 24], [0.5, 44, 17, 85], [0.8, 120, 40, 140], [1, 255, 111, 216]], accent: [255, 111, 216] },
  { sky: [[0, 8, 18, 38], [0.5, 27, 42, 94], [0.8, 20, 110, 105], [1, 140, 220, 190]], accent: [255, 240, 180] },
  { sky: [[0, 22, 10, 46], [0.45, 90, 30, 110], [0.75, 198, 90, 138], [1, 255, 179, 122]], accent: [127, 243, 255] },
];
// Stars, fixed for the whole video.
const STARS = [];
for (let i = 0; i < 340; i++) STARS.push({ x: rnd() * W, y: rnd() * H * 0.72, s: 0.5 + rnd() * 1.6, ph: rnd() * 6.28, sp: 0.4 + rnd() * 1.6 });
// Nebula blobs per scene.
const BLOBS = [];
for (let s = 0; s < 5; s++) {
  const arr = [];
  for (let i = 0; i < 6; i++) {
    arr.push({ x: 40 + rnd() * (W - 80), y: 40 + rnd() * 420, r: 90 + rnd() * 150, c: [[255, 120, 200], [140, 90, 255], [90, 220, 255], [255, 170, 90]][Math.floor(rnd() * 4)], a: 0.10 + rnd() * 0.12, dx: (rnd() - 0.5) * 14, dy: (rnd() - 0.5) * 8 });
  }
  BLOBS.push(arr);
}
function skyColor(pal, y) {
  const t = y / H, stops = pal.sky;
  for (let i = 0; i < stops.length - 1; i++) {
    if (t <= stops[i + 1][0]) {
      const f = (t - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      return [lerp(stops[i][1], stops[i + 1][1], f), lerp(stops[i][2], stops[i + 1][2], f), lerp(stops[i][3], stops[i + 1][3], f)];
    }
  }
  return stops[stops.length - 1].slice(1);
}

// The hooded traveller: dark silhouette, rim-lit on one side.
// cx = centre x, y0 = feet baseline, h = height in px, lean = horizontal sway.
function traveller(cx, y0, h, t, accent, glowOrb) {
  const u = (v) => cx + v * h * 0.42;
  const v = (f) => y0 - f * h;
  const sway = Math.sin(t * 0.9) * h * 0.012;
  const pts = [
    [u(0) + sway, v(1.0)], [u(0.17) + sway, v(0.94)], [u(0.30) + sway, v(0.80)],
    [u(0.36) + sway, v(0.55)], [u(0.30) + sway, v(0.30)], [u(0.44) + sway, v(0.02)],
    [u(-0.44) + sway, v(0.02)], [u(-0.30) + sway, v(0.30)], [u(-0.36) + sway, v(0.55)],
    [u(-0.30) + sway, v(0.80)], [u(-0.17) + sway, v(0.94)],
  ];
  fillPoly(pts, 12, 8, 22);
  // Rim light along the right edge.
  const rim = [[u(0.17) + sway, v(0.94)], [u(0.30) + sway, v(0.80)], [u(0.36) + sway, v(0.55)], [u(0.30) + sway, v(0.30)], [u(0.44) + sway, v(0.02)]];
  for (let i = 0; i < rim.length - 1; i++) line(Math.round(rim[i][0]), Math.round(rim[i][1]), Math.round(rim[i + 1][0]), Math.round(rim[i + 1][1]), accent[0], accent[1], accent[2], 0.55);
  // Staff with a glowing orb, held on the right.
  const hx = u(0.30) + sway, hy = v(0.45), tx = hx + h * 0.10, ty = v(0.98);
  line(Math.round(hx), Math.round(hy), Math.round(tx), Math.round(ty), 30, 22, 44, 0.9);
  if (glowOrb) glow(tx, ty, h * 0.16, accent[0], accent[1], accent[2], 0.85);
  circle(tx, ty, Math.max(2, h * 0.03), accent[0], accent[1], accent[2], 0.95);
}
// Chrome monolith: tall trapezoid with a metallic horizontal gradient.
function monolith(x, w, yBase, hgt, tint) {
  const top = w * 0.55;
  const pts = [[x, yBase], [x + (w - top) / 2, yBase - hgt], [x + (w - top) / 2 + top, yBase - hgt], [x + w, yBase]];
  fillPoly(pts, 16, 14, 26);
  const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(W - 1, Math.ceil(x + w));
  for (let y = Math.max(0, Math.floor(yBase - hgt)); y <= Math.min(H - 1, Math.ceil(yBase)); y++) {
    const f = (y - (yBase - hgt)) / hgt; // 0 top, 1 bottom
    const left = x + (w - top) / 2 * (1 - f), right = left + top + (w - top) * f;
    for (let xx = Math.max(x0, Math.ceil(left)); xx <= Math.min(x1, Math.floor(right)); xx++) {
      const g = (xx - left) / Math.max(1, right - left); // 0..1 across
      const band = 0.55 + 0.45 * Math.sin(g * Math.PI); // bright centre stripe
      const base = 26 + band * 90;
      setPx(xx, y, clamp(base * tint[0], 0, 255), clamp(base * tint[1], 0, 255), clamp(base * tint[2] + 20, 0, 255));
    }
  }
  // Glowing top edge.
  line(Math.round(x + (w - top) / 2), Math.round(yBase - hgt), Math.round(x + (w - top) / 2 + top), Math.round(yBase - hgt), tint[0] * 2, tint[1] * 2, tint[2] * 2, 0.7);
}
// Sigil: concentric rings, spokes, orbiting glyph triangles.
function sigil(cx, cy, R, t, col) {
  ring(cx, cy, R, 2, col[0], col[1], col[2], 0.8);
  ring(cx, cy, R * 0.72, 2, col[0], col[1], col[2], 0.6);
  ring(cx, cy, R * 0.3, 2, col[0], col[1], col[2], 0.5);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + t * 0.12;
    line(Math.round(cx + Math.cos(a) * R * 0.72), Math.round(cy + Math.sin(a) * R * 0.72),
      Math.round(cx + Math.cos(a) * R), Math.round(cy + Math.sin(a) * R), col[0], col[1], col[2], 0.5);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2 + t * 0.25;
    const px = cx + Math.cos(a) * R * 0.45, py = cy + Math.sin(a) * R * 0.45;
    circle(px, py, 4, col[0], col[1], col[2], 0.9);
    glow(px, py, 14, col[0], col[1], col[2], 0.5);
  }
  glow(cx, cy, R * 1.15, col[0], col[1], col[2], 0.16);
}
// Dark ridge along the bottom.
function ridge(yBase, amp, t) {
  const pts = [[0, H], [0, yBase]];
  for (let x = 0; x <= W; x += 24) pts.push([x, yBase + Math.sin(x * 0.02 + t * 0.1) * amp + Math.sin(x * 0.05) * amp * 0.5]);
  pts.push([W, yBase], [W, H]);
  fillPoly(pts, 10, 7, 18);
}

function drawFrame(t) {
  buf.fill(0);
  const s = Math.min(4, Math.floor(t / 9));
  const st = t - s * 9, p = st / 9;
  const pal = PALETTES[s], acc = pal.accent;
  // Sky gradient.
  for (let y = 0; y < H; y++) {
    const c = skyColor(pal, y);
    for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; }
  }
  // Nebula blobs, drifting slowly.
  for (const b of BLOBS[s]) glow(b.x + b.dx * Math.sin(t * 0.05), b.y + b.dy * Math.cos(t * 0.04), b.r, b.c[0], b.c[1], b.c[2], b.a);
  // Stars with twinkle.
  for (const st2 of STARS) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * st2.sp + st2.ph));
    const br = 200 * tw * st2.s;
    addPx(Math.round(st2.x), Math.round(st2.y), br, br, Math.min(255, br * 1.1), 0.9);
    if (st2.s > 1.4) { addPx(Math.round(st2.x) + 1, Math.round(st2.y), br * 0.5, br * 0.5, br * 0.5, 0.7); addPx(Math.round(st2.x), Math.round(st2.y) + 1, br * 0.5, br * 0.5, br * 0.5, 0.7); }
  }
  if (s === 0) {
    // Opening: ringed planet low, traveller on the ridge, sigil fades in.
    glow(360, 640, 130, 255, 170, 110, 0.5);
    circle(360, 640, 74, 220, 150, 90, 0.85);
    glow(360, 640, 74, 255, 200, 140, 0.25);
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI * (1.05 + (i / 24) * 0.9);
      line(Math.round(360 + Math.cos(a) * 100), Math.round(640 + Math.sin(a) * 26), Math.round(360 + Math.cos(a + 0.12) * 100), Math.round(640 + Math.sin(a + 0.12) * 26), 255, 210, 150, 0.8);
    }
    ridge(760, 6, t);
    traveller(240, 780, 210, t, acc, true);
    const sa = clamp(p * 1.4 - 0.2, 0, 1); // sigil fades in
    if (sa > 0) { glow(240, 560, 120 * sa, acc[0], acc[1], acc[2], 0.12 * sa); sigil(240, 560, 95, t, acc); }
    if (p > 0.85) glow(240, 470, 60, 255, 240, 200, (p - 0.85) * 2); // first light flare
  } else if (s === 1) {
    // Chrome valley: monoliths, traveller walks right, planet rises.
    const rise = 700 - p * 260;
    glow(120, rise, 150, 255, 200, 130, 0.45);
    circle(120, rise, 88, 230, 170, 110, 0.85);
    monolith(30, 90, 800, 300 + p * 40, [1.1, 1.0, 1.3]);
    monolith(150, 70, 810, 230, [0.9, 1.1, 1.2]);
    monolith(300, 110, 800, 360, [1.2, 1.0, 1.1]);
    monolith(410, 60, 810, 200, [0.9, 1.0, 1.3]);
    ridge(800, 8, t);
    traveller(110 + p * 260, 815, 120, t, acc, true);
    if (p > 0.6) { // shooting star
      const q = (p - 0.6) / 0.4;
      line(Math.round(420 - q * 220), Math.round(120 + q * 90), Math.round(460 - q * 220), Math.round(100 + q * 90), 255, 255, 255, 0.9 * (1 - q));
    }
  } else if (s === 2) {
    // The sigil gate: portal opens in the sky, traveller reaches up.
    const R = 40 + p * 150;
    glow(240, 330, R * 1.3, acc[0], acc[1], acc[2], 0.10 + p * 0.25);
    sigil(240, 330, R, t, acc);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.2;
      line(Math.round(240 + Math.cos(a) * R * 0.4), Math.round(330 + Math.sin(a) * R * 0.4), Math.round(240 + Math.cos(a) * R * 1.5), Math.round(330 + Math.sin(a) * R * 1.5), acc[0], acc[1], acc[2], 0.35 * p);
    }
    ridge(790, 6, t);
    traveller(240, 800, 190, t, acc, true);
    glow(240, 330, 30 + p * 40, 255, 255, 255, 0.3 * p);
  } else if (s === 3) {
    // Star map: floating chrome crystal, traveller close on the right.
    const cx = 200 + Math.sin(t * 0.3) * 12, cy = 380 + Math.sin(t * 0.5) * 10;
    glow(cx, cy, 150, acc[0], acc[1], acc[2], 0.35);
    const cry = [[cx, cy - 120], [cx + 55, cy], [cx, cy + 120], [cx - 55, cy]];
    fillPoly(cry, 40, 36, 70);
    line(Math.round(cx), Math.round(cy - 120), Math.round(cx + 55), Math.round(cy), 255, 250, 220, 0.9);
    line(Math.round(cx + 55), Math.round(cy), Math.round(cx), Math.round(cy + 120), 255, 250, 220, 0.9);
    line(Math.round(cx), Math.round(cy + 120), Math.round(cx - 55), Math.round(cy), 200, 190, 230, 0.7);
    line(Math.round(cx - 55), Math.round(cy), Math.round(cx), Math.round(cy - 120), 200, 190, 230, 0.7);
    line(Math.round(cx), Math.round(cy - 120), Math.round(cx), Math.round(cy + 120), 255, 255, 255, 0.5);
    // Orbiting sparkles around the crystal.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + t * 0.6;
      const ox = cx + Math.cos(a) * 95, oy = cy + Math.sin(a) * 40;
      circle(ox, oy, 2.5, 255, 240, 190, 0.9); glow(ox, oy, 10, 255, 230, 170, 0.5);
    }
    ridge(800, 7, t);
    traveller(350, 820, 260, t, acc, true);
    sigil(120, 180, 46, t * 0.5, acc);
  } else {
    // Return: same ridge as the opening, traveller remembered, nebula blazing.
    glow(360, 640, 150, 255, 170, 110, 0.55);
    circle(360, 640, 80, 225, 155, 95, 0.9);
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI * (1.05 + (i / 24) * 0.9);
      line(Math.round(360 + Math.cos(a) * 108), Math.round(640 + Math.sin(a) * 28), Math.round(360 + Math.cos(a + 0.12) * 108), Math.round(640 + Math.sin(a + 0.12) * 28), 255, 210, 150, 0.8);
    }
    ridge(760, 6, t);
    traveller(240, 780, 210, t, acc, true);
    glow(240, 560, 130, acc[0], acc[1], acc[2], 0.14 + p * 0.1);
    sigil(240, 560, 95, t, acc);
    glow(240, 470, 40 + p * 30, 255, 244, 210, 0.25 + p * 0.35); // closing flare
  }
  // Vignette.
  for (let y = 0; y < H; y++) {
    const vy = Math.pow(Math.abs(y - H / 2) / (H / 2), 2) * 0.28;
    for (let x = 0; x < W; x++) {
      const vx = Math.pow(Math.abs(x - W / 2) / (W / 2), 2) * 0.28;
      const f = 1 - Math.min(0.42, (vx + vy) / 2);
      const i = (y * W + x) * 3;
      buf[i] *= f; buf[i + 1] *= f; buf[i + 2] *= f;
    }
  }
  process.stdout.write(Buffer.from(buf));
}

const total = FPS * DUR;
for (let f = 0; f < total; f++) drawFrame(f / FPS);
process.stderr.write(`rendered ${total} frames ${W}x${H}\n`);
