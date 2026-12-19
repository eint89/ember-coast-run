// Renderer: a hand-built 3D painter for the Ember Coast.
// Terrain is a real heightfield mesh, the sea glints, gates hang in the air
// as lit rings, and the aircraft is drawn large in the chase view with its
// control surfaces moving. No images, no libraries: every pixel is code.

import { terrainHeight, groundColour, WORLD } from './world.js';

export const VIEW = { w: 1280, h: 720, fov: 1.18 };
const SUN = { az: 2.45, el: 0.62 };            // late-afternoon sun, west-southwest
const FOG = [196, 216, 232];

export function makeCamera() {
  return { x: 0, y: 60, z: 300, yaw: Math.PI / 2, pitch: 0, roll: 0, shake: 0 };
}

// Chase camera: trails the aircraft, banks a little with it, never fights.
export function updateCamera(cam, a, dt, mode) {
  const back = mode === 'cockpit' ? 0 : 30;
  const up = mode === 'cockpit' ? 1.4 : 9.5;
  const fx = Math.sin(a.heading), fz = -Math.cos(a.heading);
  const tx = a.x - fx * back, tz = a.z - fz * back;
  const ty = a.y + up - Math.sin(a.pitch) * back * 0.55;
  const k = mode === 'cockpit' ? 1 : 1 - Math.exp(-dt * 4.2);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * k;
  cam.yaw = a.heading;
  cam.pitch = a.pitch * 0.72 - 0.045;
  cam.roll = a.roll * (mode === 'cockpit' ? 1 : 0.42);
  const floor = terrainHeight(cam.x, cam.z) + 3.2;
  if (cam.y < floor) cam.y = floor;
}

function basis(cam) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  // forward, right, up in world space (x east, y up, z south)
  const f = [sy * cp, sp, -cy * cp];
  let r = [cy, 0, sy];
  let u = [-sy * sp, cp, cy * sp];
  const rr = [r[0] * cr + u[0] * sr, r[1] * cr + u[1] * sr, r[2] * cr + u[2] * sr];
  const uu = [u[0] * cr - r[0] * sr, u[1] * cr - r[1] * sr, u[2] * cr - r[2] * sr];
  return { f, r: rr, u: uu };
}

export function projector(cam, shakeX = 0, shakeY = 0) {
  const { f, r, u } = basis(cam);
  const focal = (VIEW.w / 2) / Math.tan(VIEW.fov / 2);
  return (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * f[0] + dy * f[1] + dz * f[2];
    if (cz < 2.5) return null;
    const cx = dx * r[0] + dy * r[1] + dz * r[2];
    const cyv = dx * u[0] + dy * u[1] + dz * u[2];
    return {
      x: VIEW.w / 2 + (cx / cz) * focal + shakeX,
      y: VIEW.h / 2 - (cyv / cz) * focal + shakeY,
      z: cz, s: focal / cz,
    };
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function fogged(rgb, dist) {
  const t = clamp((dist - 900) / 5200, 0, 0.92);
  return `rgb(${Math.round(rgb[0] + (FOG[0] - rgb[0]) * t)},${Math.round(rgb[1] + (FOG[1] - rgb[1]) * t)},${Math.round(rgb[2] + (FOG[2] - rgb[2]) * t)})`;
}

export function drawSky(ctx, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#2e6db4'); g.addColorStop(0.42, '#6fa8d8');
  g.addColorStop(0.62, '#bcd9ec'); g.addColorStop(0.72, '#f2ddba');
  g.addColorStop(1, '#e8d9bd');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Sun with a warm halo, placed by azimuth relative to the camera.
  const rel = wrapAngle(SUN.az - cam.yaw);
  if (Math.abs(rel) < 1.5) {
    const focal = (VIEW.w / 2) / Math.tan(VIEW.fov / 2);
    const sx = VIEW.w / 2 + Math.tan(rel) * focal;
    const sy = VIEW.h / 2 - Math.tan(SUN.el - cam.pitch) * focal;
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 300);
    halo.addColorStop(0, 'rgba(255,244,205,0.95)');
    halo.addColorStop(0.12, 'rgba(255,226,160,0.55)');
    halo.addColorStop(1, 'rgba(255,226,160,0)');
    ctx.fillStyle = halo; ctx.fillRect(sx - 300, sy - 300, 600, 600);
    ctx.fillStyle = '#fff7dc';
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  }
  // High cirrus streaks.
  ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 7; i++) {
    const y = 36 + i * 34 + Math.sin(t * 0.01 + i) * 3;
    const x = ((i * 337 - cam.yaw * 260) % 1500 + 1500) % 1500 - 120;
    ctx.beginPath(); ctx.ellipse(x, y, 190, 7 + i, -0.04, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function drawTerrain(ctx, cam, project) {
  const quads = [];
  const rings = [
    { step: 230, extent: 4600 },
    { step: 58, extent: 1218 },
  ];
  for (const ring of rings) {
    const cx = Math.round(cam.x / ring.step) * ring.step;
    const cz = Math.round(cam.z / ring.step) * ring.step;
    const n = Math.floor(ring.extent / ring.step);
    const heights = new Map();
    const H = (gx, gz) => {
      const key = gx + ',' + gz;
      let v = heights.get(key);
      if (v === undefined) { v = terrainHeight(gx, gz); heights.set(key, v); }
      return v;
    };
    for (let i = -n; i < n; i++) {
      for (let j = -n; j < n; j++) {
        const x0 = cx + i * ring.step, z0 = cz + j * ring.step;
        const x1 = x0 + ring.step, z1 = z0 + ring.step;
        const h00 = H(x0, z0), h10 = H(x1, z0), h01 = H(x0, z1), h11 = H(x1, z1);
        const mx = x0 + ring.step / 2, mz = z0 + ring.step / 2;
        const mh = (h00 + h10 + h01 + h11) / 4;
        const dist = Math.hypot(mx - cam.x, mz - cam.z);
        if (ring.step > 100 && dist < 1150) continue;      // near ring covers it
        if (dist > 6400) continue;
        const p00 = project(x0, Math.max(h00, -2), z0), p10 = project(x1, Math.max(h10, -2), z0);
        const p01 = project(x0, Math.max(h01, -2), z1), p11 = project(x1, Math.max(h11, -2), z1);
        if (!p00 || !p10 || !p01 || !p11) continue;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / ring.step;
        let rgb;
        if (mh < 0.4) {
          // Sea: deep blue-green, lighter over the shallows.
          const depth = clamp(-mh / 30, 0, 1);
          rgb = [38 + (1 - depth) * 66, 104 + (1 - depth) * 62, 150 + (1 - depth) * 44];
        } else {
          rgb = groundColour(mx, mz, mh, slope);
          // Sun shading from the height gradient.
          const shade = clamp(1 + ((h00 - h11) / ring.step) * 0.55 + ((h10 - h01) / ring.step) * 0.3, 0.62, 1.28);
          rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade];
        }
        quads.push({ pts: [p00, p10, p11, p01], depth: (p00.z + p11.z) / 2, rgb, sea: mh < 0.4, mx, mz });
      }
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    ctx.fillStyle = fogged(q.rgb, q.depth);
    ctx.beginPath();
    ctx.moveTo(q.pts[0].x, q.pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(q.pts[i].x, q.pts[i].y);
    ctx.closePath(); ctx.fill();
  }
  // Sun glints on the water.
  ctx.save(); ctx.fillStyle = 'rgba(255,240,200,0.5)';
  for (const q of quads) {
    if (!q.sea || q.depth > 2600) continue;
    const spark = Math.sin(q.mx * 0.11 + q.mz * 0.17) * Math.sin(q.mx * 0.031 - q.mz * 0.043);
    if (spark > 0.86) {
      const p = q.pts[0];
      ctx.fillRect(p.x, p.y, Math.max(1.5, p.s * 9), 1.6);
    }
  }
  ctx.restore();
}

function poly(ctx, pts, fill) {
  if (pts.some(p => !p)) return;
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fill();
}

function drawRunway(ctx, project, t) {
  const rw = WORLD.runway, hl = rw.length / 2, hw = rw.width / 2, y = 14.4;
  // Apron and taxiway.
  poly(ctx, [project(-hl - 60, y - 0.2, -hw - 70), project(hl + 60, y - 0.2, -hw - 70),
             project(hl + 60, y - 0.2, hw + 130), project(-hl - 60, y - 0.2, hw + 130)], '#8d9291');
  // Asphalt strip.
  poly(ctx, [project(-hl, y, -hw), project(hl, y, -hw), project(hl, y, hw), project(-hl, y, hw)], '#3c4147');
  // Threshold piano keys, centreline dashes, touchdown marks.
  ctx.fillStyle = '#eef1f2';
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const z = i * 5.4;
      poly(ctx, [project(end * (hl - 34), y + 0.15, z - 1.7), project(end * (hl - 4), y + 0.15, z - 1.7),
                 project(end * (hl - 4), y + 0.15, z + 1.7), project(end * (hl - 34), y + 0.15, z + 1.7)], '#eef1f2');
    }
  }
  for (let x = -hl + 70; x < hl - 60; x += 62) {
    poly(ctx, [project(x, y + 0.15, -1.1), project(x + 34, y + 0.15, -1.1),
               project(x + 34, y + 0.15, 1.1), project(x, y + 0.15, 1.1)], '#f4f6f6');
  }
  for (const sx of [-hl + 150, -hl + 215, hl - 150, hl - 215]) {
    for (const sz of [-9, 9]) {
      poly(ctx, [project(sx - 16, y + 0.15, sz - 2.4), project(sx + 16, y + 0.15, sz - 2.4),
                 project(sx + 16, y + 0.15, sz + 2.4), project(sx - 16, y + 0.15, sz + 2.4)], '#e8ecec');
    }
  }
  // Edge lights and PAPI, lit amber/white/red.
  for (let x = -hl; x <= hl; x += 75) {
    for (const sz of [-hw - 3, hw + 3]) {
      const p = project(x, y + 1.2, sz);
      if (!p) continue;
      const r = clamp(p.s * 1.5, 1.2, 5);
      ctx.fillStyle = 'rgba(255,214,120,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd678';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = project(-hl + 130, y + 1.4, -hw - 14 - i * 7);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ff5a4a' : '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 1.8, 1.6, 6), 0, Math.PI * 2); ctx.fill();
  }
  // Windsleeve by the tower.
  const wp = project(-300, terrainHeight(-300, -150), -150);
  const wt = project(-300, terrainHeight(-300, -150) + 15, -150);
  if (wp && wt) {
    ctx.strokeStyle = '#dfe5e8'; ctx.lineWidth = Math.max(1, wt.s * 0.5);
    ctx.beginPath(); ctx.moveTo(wp.x, wp.y); ctx.lineTo(wt.x, wt.y); ctx.stroke();
    const sway = Math.sin(t * 2.1) * 0.12;
    const tip = project(-300 + Math.cos(sway) * 11, terrainHeight(-300, -150) + 14.2, -150 + Math.sin(sway) * 11);
    if (tip) {
      ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = Math.max(2, wt.s * 1.5); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(wt.x, wt.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    }
  }
}

function drawScenery(ctx, project, scenery, cam) {
  const visible = [];
  for (const it of scenery) {
    const d = Math.hypot(it.x - cam.x, it.z - cam.z);
    if (d > 3400) continue;
    const base = project(it.x, it.y, it.z);
    if (base) visible.push({ it, base, d });
  }
  visible.sort((a, b) => b.d - a.d);
  for (const { it, base, d } of visible) {
    const s = base.s;
    if (it.kind === 'pine') {
      const hgt = it.tall * s, wid = it.w * s;
      if (hgt < 3) continue;
      ctx.fillStyle = fogged([44, 92, 52], d);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y - hgt);
      ctx.lineTo(base.x - wid * 0.62, base.y - hgt * 0.34);
      ctx.lineTo(base.x - wid * 0.3, base.y - hgt * 0.34);
      ctx.lineTo(base.x - wid * 0.78, base.y);
      ctx.lineTo(base.x + wid * 0.78, base.y);
      ctx.lineTo(base.x + wid * 0.3, base.y - hgt * 0.34);
      ctx.lineTo(base.x + wid * 0.62, base.y - hgt * 0.34);
      ctx.closePath(); ctx.fill();
    } else if (it.kind === 'lighthouse') {
      const hgt = it.tall * s, wid = Math.max(3, it.w * s * 0.5);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#e8e2d4' : '#c8452c';
        const y0 = base.y - hgt * i / 5, y1 = base.y - hgt * (i + 1) / 5;
        const w0 = wid * (1 - i * 0.09), w1 = wid * (1 - (i + 1) * 0.09);
        ctx.beginPath();
        ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x + w0, y0);
        ctx.lineTo(base.x + w1, y1); ctx.lineTo(base.x - w1, y1);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#2c343c';
      ctx.fillRect(base.x - wid * 0.62, base.y - hgt - wid * 0.7, wid * 1.24, wid * 0.75);
      ctx.fillStyle = 'rgba(255,232,150,0.9)';
      ctx.beginPath(); ctx.arc(base.x, base.y - hgt - wid * 0.32, Math.max(1.6, wid * 0.3), 0, Math.PI * 2); ctx.fill();
    } else {
      // House / tower: lit wall, shaded wall, pitched roof.
      const w = it.w * s, hgt = it.tall * s;
      if (hgt < 2.5) continue;
      const wall = it.kind === 'tower' ? [206, 214, 218]
        : it.tone < 0.33 ? [238, 228, 204] : it.tone < 0.66 ? [232, 206, 178] : [222, 222, 216];
      const roof = it.tone < 0.5 ? [164, 74, 52] : [110, 88, 76];
      ctx.fillStyle = fogged(wall, d);
      ctx.fillRect(base.x - w / 2, base.y - hgt, w, hgt);
      ctx.fillStyle = fogged([wall[0] * 0.72, wall[1] * 0.72, wall[2] * 0.74], d);
      ctx.fillRect(base.x + w * 0.12, base.y - hgt, w * 0.38, hgt);
      ctx.fillStyle = fogged(roof, d);
      ctx.beginPath();
      ctx.moveTo(base.x - w * 0.62, base.y - hgt);
      ctx.lineTo(base.x, base.y - hgt - w * 0.34);
      ctx.lineTo(base.x + w * 0.62, base.y - hgt);
      ctx.closePath(); ctx.fill();
      if (it.kind === 'tower') {
        ctx.fillStyle = 'rgba(140,210,235,0.9)';
        ctx.fillRect(base.x - w * 0.44, base.y - hgt - w * 0.3, w * 0.88, w * 0.3);
      } else if (hgt > 12) {
        ctx.fillStyle = 'rgba(255,214,130,0.85)';
        ctx.fillRect(base.x - w * 0.3, base.y - hgt * 0.62, Math.max(1.4, w * 0.16), Math.max(1.4, hgt * 0.2));
        ctx.fillRect(base.x + w * 0.14, base.y - hgt * 0.62, Math.max(1.4, w * 0.16), Math.max(1.4, hgt * 0.2));
      }
    }
  }
}

function drawClouds(ctx, project, clouds, t) {
  const sorted = clouds
    .map(c => ({ c, p: project(c.x + Math.sin(t * 0.004 + c.seed) * 60, c.y, c.z) }))
    .filter(o => o.p && o.p.z > 500)
    .sort((a, b) => b.p.z - a.p.z);
  for (const { c, p } of sorted) {
    const R = c.r * p.s;
    if (R < 14) continue;
    for (let i = 0; i < c.puffs; i++) {
      const a = c.seed + i * 2.399;
      const px = p.x + Math.cos(a) * R * 0.55;
      const py = p.y + Math.sin(a * 1.7) * R * 0.13;
      const pr = R * (0.34 + 0.3 * ((i * 37 % 10) / 10));
      const g = ctx.createRadialGradient(px, py - pr * 0.3, pr * 0.1, px, py, pr);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.7, 'rgba(244,248,252,0.55)');
      g.addColorStop(1, 'rgba(240,246,252,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py, pr * 1.5, pr * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function ringPoints(gate) {
  const pts = [];
  const right = [Math.cos(gate.yaw), 0, Math.sin(gate.yaw)];
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 2;
    pts.push([
      gate.x + right[0] * Math.cos(a) * gate.r,
      gate.y + Math.sin(a) * gate.r,
      gate.z + right[2] * Math.cos(a) * gate.r,
    ]);
  }
  return pts;
}

function drawGates(ctx, project, gates, nextIndex, t) {
  const order = gates.map((g, i) => ({ g, i, p: project(g.x, g.y, g.z) }))
    .filter(o => o.p).sort((a, b) => b.p.z - a.p.z);
  for (const { g, i, p } of order) {
    const isNext = i === nextIndex;
    const pts = ringPoints(g).map(([x, y, z]) => project(x, y, z));
    if (pts.some(q => !q)) continue;
    const pulse = isNext ? 0.75 + Math.sin(t * 5) * 0.25 : 1;
    const colour = g.passed ? '74,222,128' : isNext ? '255,190,60' : '80,200,235';
    // Light pillar so the next gate reads from far away.
    if (isNext) {
      const foot = project(g.x, Math.max(terrainHeight(g.x, g.z), 0), g.z);
      if (foot) {
        const grad = ctx.createLinearGradient(0, p.y, 0, foot.y);
        grad.addColorStop(0, `rgba(${colour},${0.34 * pulse})`);
        grad.addColorStop(1, `rgba(${colour},0)`);
        ctx.fillStyle = grad;
        const w = Math.max(3, p.s * 7);
        ctx.fillRect(p.x - w / 2, p.y, w, foot.y - p.y);
      }
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(${colour},${0.28 * pulse})`;
    ctx.lineWidth = clamp(p.s * 5.2, 2, 26);
    ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke();
    ctx.strokeStyle = `rgba(${colour},${0.96 * pulse})`;
    ctx.lineWidth = clamp(p.s * 2.1, 1.4, 11);
    ctx.beginPath(); pts.forEach((q, k) => k ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke();
    // Chevron studs around the rim.
    ctx.fillStyle = `rgba(255,255,255,${0.9 * pulse})`;
    for (let k = 0; k < 8; k++) {
      const q = pts[k * 5];
      ctx.beginPath(); ctx.arc(q.x, q.y, clamp(p.s * 1.5, 1.2, 6), 0, Math.PI * 2); ctx.fill();
    }
    if (g.flash > 0) {
      ctx.strokeStyle = `rgba(255,255,255,${g.flash})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, (1 - g.flash) * 130 + 24, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

// The aircraft, seen from behind and above: painted metal, moving surfaces,
// blinking nav lights, exhaust haze and a shadow that sells the altitude.
export function drawAircraft(ctx, a, t, controls) {
  const cx = VIEW.w / 2, cy = VIEW.h * 0.60;
  const bank = a.roll * 0.58;                       // camera already banks a little
  ctx.save();
  ctx.translate(cx, cy + Math.sin(t * 7) * (a.buffet * 5 + a.rpm * 0.7));
  ctx.rotate(bank);
  const S = 1.55;
  ctx.scale(S, S);

  // Exhaust puffs trailing from the cowl.
  for (let i = 0; i < 7; i++) {
    const ph = (t * 2.6 + i / 7) % 1;
    ctx.fillStyle = `rgba(235,240,244,${0.16 * (1 - ph) * (0.3 + a.rpm)})`;
    ctx.beginPath();
    ctx.ellipse(16 + ph * 26, 30 + ph * 62, 5 + ph * 17, 4 + ph * 11, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const wing = (side) => {
    const tipX = side * 168, tipY = 26 - Math.abs(a.roll) * 6;
    const g = ctx.createLinearGradient(0, -6, 0, 44);
    g.addColorStop(0, '#f3f5f6'); g.addColorStop(0.55, '#c9d4da'); g.addColorStop(1, '#93a6b1');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(side * 14, -8);
    ctx.lineTo(tipX, tipY - 13);
    ctx.quadraticCurveTo(tipX + side * 13, tipY - 4, tipX + side * 6, tipY + 8);
    ctx.lineTo(side * 20, 34);
    ctx.closePath(); ctx.fill();
    // Ember cheatline and tip tank.
    ctx.fillStyle = '#d8502e';
    ctx.beginPath();
    ctx.moveTo(side * 16, 20); ctx.lineTo(tipX + side * 4, tipY + 2);
    ctx.lineTo(tipX + side * 6, tipY + 9); ctx.lineTo(side * 20, 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b23c20';
    ctx.beginPath(); ctx.ellipse(tipX + side * 4, tipY - 1, 12, 7.5, side * 0.16, 0, Math.PI * 2); ctx.fill();
    // Aileron, deflecting with roll input.
    const defl = controls.rollIn * side * 9;
    ctx.fillStyle = '#aebec7';
    ctx.beginPath();
    ctx.moveTo(side * 92, 24 + defl * 0.4);
    ctx.lineTo(side * 158, tipY + 6 + defl);
    ctx.lineTo(side * 160, tipY + 11 + defl);
    ctx.lineTo(side * 94, 31 + defl * 0.4);
    ctx.closePath(); ctx.fill();
    // Flap near the root.
    ctx.fillStyle = '#9fb2bd';
    ctx.beginPath();
    ctx.moveTo(side * 24, 29); ctx.lineTo(side * 88, 25 + a.flaps * 6);
    ctx.lineTo(side * 88, 31 + a.flaps * 7); ctx.lineTo(side * 26, 35);
    ctx.closePath(); ctx.fill();
    // Nav light: port red, starboard green.
    const lit = 0.55 + 0.45 * Math.sin(t * 6 + (side < 0 ? 0 : 2.4));
    ctx.fillStyle = side < 0 ? `rgba(255,70,55,${lit})` : `rgba(60,255,140,${lit})`;
    ctx.beginPath(); ctx.arc(tipX + side * 13, tipY - 2, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = side < 0 ? 'rgba(255,70,55,0.22)' : 'rgba(60,255,140,0.22)';
    ctx.beginPath(); ctx.arc(tipX + side * 13, tipY - 2, 11, 0, Math.PI * 2); ctx.fill();
  };
  wing(-1); wing(1);

  // Tailplane and fin.
  ctx.fillStyle = '#c3d0d8';
  ctx.beginPath();
  ctx.moveTo(-58, 86); ctx.lineTo(58, 86); ctx.lineTo(44, 100); ctx.lineTo(-44, 100);
  ctx.closePath(); ctx.fill();
  const elev = controls.pitchIn * 7;
  ctx.fillStyle = '#a7b8c2';
  ctx.beginPath();
  ctx.moveTo(-52, 94 + elev); ctx.lineTo(52, 94 + elev); ctx.lineTo(42, 103 + elev); ctx.lineTo(-42, 103 + elev);
  ctx.closePath(); ctx.fill();
  const finG = ctx.createLinearGradient(0, 20, 0, 96);
  finG.addColorStop(0, '#e05836'); finG.addColorStop(1, '#b23c20');
  ctx.fillStyle = finG;
  ctx.beginPath();
  ctx.moveTo(-4, 96); ctx.lineTo(-3, 34); ctx.quadraticCurveTo(0, 18, 9, 26);
  ctx.lineTo(15, 92); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6e8d8';
  ctx.beginPath(); ctx.arc(5, 52, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8502e';
  ctx.beginPath(); ctx.arc(5, 52, 3.4, 0, Math.PI * 2); ctx.fill();

  // Fuselage spine, from cowl to tail cone.
  const bodyG = ctx.createLinearGradient(-26, 0, 26, 0);
  bodyG.addColorStop(0, '#8fa5b1'); bodyG.addColorStop(0.32, '#eef2f3');
  bodyG.addColorStop(0.58, '#d7e0e5'); bodyG.addColorStop(1, '#7e95a3');
  ctx.fillStyle = bodyG;
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.bezierCurveTo(20, -58, 25, -30, 23, 2);
  ctx.bezierCurveTo(21, 40, 13, 74, 5, 100);
  ctx.lineTo(-5, 100);
  ctx.bezierCurveTo(-13, 74, -21, 40, -23, 2);
  ctx.bezierCurveTo(-25, -30, -20, -58, 0, -64);
  ctx.closePath(); ctx.fill();
  // Ember cheatlines along the spine.
  ctx.strokeStyle = '#d8502e'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 17, -34);
    ctx.bezierCurveTo(side * 20, 4, side * 14, 52, side * 6, 96);
    ctx.stroke();
  }
  // Canopy with a sky reflection and the pilot's helmet inside.
  const canG = ctx.createLinearGradient(-16, -46, 16, 6);
  canG.addColorStop(0, '#bfe3f2'); canG.addColorStop(0.45, '#4d84a6'); canG.addColorStop(1, '#274b63');
  ctx.fillStyle = canG;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(15, -44, 17, -16, 14, 4);
  ctx.bezierCurveTo(9, 14, -9, 14, -14, 4);
  ctx.bezierCurveTo(-17, -16, -15, -44, 0, -48);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2f4f5';
  ctx.beginPath(); ctx.arc(0, -12, 7.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8502e';
  ctx.beginPath(); ctx.arc(0, -14.5, 7.6, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-10, -40); ctx.quadraticCurveTo(-13, -18, -8, 2); ctx.stroke();
  ctx.strokeStyle = '#5d7482'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-15, -24); ctx.quadraticCurveTo(0, -18, 15, -24); ctx.stroke();

  // Propeller: blurred disc, two ghost blades, spinner.
  const propR = 56;
  ctx.fillStyle = `rgba(30,38,44,${0.10 + a.rpm * 0.13})`;
  ctx.beginPath(); ctx.ellipse(0, -62, propR, propR * 0.30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(240,246,248,${0.28 + a.rpm * 0.3})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -62, propR, propR * 0.30, 0, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const ang = a.propAngle + i * Math.PI;
    const bx = Math.cos(ang) * propR * 0.94, by = -62 + Math.sin(ang) * propR * 0.28;
    ctx.strokeStyle = `rgba(24,30,36,${0.5 - a.rpm * 0.28})`; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-bx * 0.14, -62 - (by + 62) * 0.14); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#f5c542';
    ctx.beginPath(); ctx.arc(bx, by, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#c8452c';
  ctx.beginPath(); ctx.ellipse(0, -62, 8.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath(); ctx.ellipse(-2.6, -64, 3, 1.8, -0.5, 0, Math.PI * 2); ctx.fill();

  // Landing gear legs when down.
  if (a.gearDown) {
    ctx.strokeStyle = '#4a5862'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 15, 26); ctx.lineTo(side * 24, 52); ctx.stroke();
      ctx.fillStyle = '#232a30';
      ctx.beginPath(); ctx.ellipse(side * 25, 56, 6.4, 8.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#aebec7';
      ctx.beginPath(); ctx.ellipse(side * 25, 56, 2.8, 3.8, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, -8); ctx.stroke();
  }
  // White strobe on the tail.
  if ((t * 1.4) % 1 < 0.07) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 101, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(0, 101, 15, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawShadow(ctx, project, a) {
  const ground = Math.max(terrainHeight(a.x, a.z), 0);
  const p = project(a.x, ground + 0.6, a.z);
  if (!p) return;
  const agl = a.y - ground;
  const alpha = clamp(0.42 - agl / 900, 0, 0.42);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(-a.roll * 0.4);
  ctx.fillStyle = `rgba(18,30,26,${alpha})`;
  ctx.beginPath(); ctx.ellipse(0, 0, clamp(p.s * 15, 6, 190), clamp(p.s * 4.6, 2.4, 58), 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, clamp(p.s * 4, 3, 52), clamp(p.s * 9, 5, 110), 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function renderScene(ctx, state) {
  const { cam, aircraft: a, gates, nextGate, scenery, clouds, t, controls, mode } = state;
  const shake = a.buffet * 3.4 + (a.onGround && a.speed > 8 ? 0.8 : 0);
  const project = projector(cam, Math.sin(t * 47) * shake, Math.cos(t * 53) * shake);
  drawSky(ctx, cam, t);
  drawTerrain(ctx, cam, project);
  drawRunway(ctx, project, t);
  drawScenery(ctx, project, scenery, cam);
  drawGates(ctx, project, gates, nextGate, t);
  drawShadow(ctx, project, a);
  drawClouds(ctx, project, clouds, t);
  if (mode === 'chase') drawAircraft(ctx, a, t, controls);
  return project;
}
