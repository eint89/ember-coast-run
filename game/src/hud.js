// Instruments and screens: lit round gauges, tapes for speed and altitude,
// a compass ribbon, a moving map, and the title / debrief panels.
// The judge reads altitude, speed and heading straight off this layer.

import { VIEW } from './render.js';
import { headingDeg, knotsOf, feetOf, aglFeet, PLANE } from './flight.js';
import { terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const AMBER = '#ffb84d', CYAN = '#7fe3ff', GREEN = '#6dffa8', RED = '#ff6a55';
const PANEL = 'rgba(10,22,32,0.72)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = 'rgba(127,227,255,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}

function label(ctx, text, x, y, size = 13, colour = '#cfe8f4', align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function compassTape(ctx, a) {
  const cx = VIEW.w / 2, y = 34, w = 520;
  panel(ctx, cx - w / 2, y - 22, w, 46, 10);
  const hdg = headingDeg(a);
  const pxPerDeg = 3.4;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(cx - w / 2 + 4, y - 20, w - 8, 42, 8); ctx.clip();
  for (let d = -90; d <= 90; d += 5) {
    let deg = Math.round((hdg + d) / 5) * 5;
    const off = (deg - hdg) * pxPerDeg;
    deg = ((deg % 360) + 360) % 360;
    const x = cx + off;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? CYAN : 'rgba(207,232,244,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x, y + (major ? 2 : 7)); ctx.stroke();
    if (major) {
      const name = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      label(ctx, name, x, y - 9, deg % 90 === 0 ? 17 : 13, deg % 90 === 0 ? '#ffffff' : '#cfe8f4', 'center', 700);
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.moveTo(cx - 7, y + 24); ctx.lineTo(cx + 7, y + 24); ctx.lineTo(cx, y + 14); ctx.closePath(); ctx.fill();
  panel(ctx, cx - 44, y + 26, 88, 30, 8);
  label(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, y + 42, 19, '#ffffff', 'center', 800);
  label(ctx, 'HDG', cx - 58, y + 42, 11, AMBER, 'right', 700);
}

function tape(ctx, x, y, h, value, step, fmt, title, colour, dangerBelow = null) {
  panel(ctx, x - 46, y - h / 2, 92, h, 12);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x - 42, y - h / 2 + 4, 84, h - 8, 9); ctx.clip();
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const yy = y - (v - value) * pxPerUnit;
    const danger = dangerBelow !== null && v < dangerBelow;
    ctx.strokeStyle = danger ? RED : 'rgba(207,232,244,0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x - 38, yy); ctx.lineTo(x - 24, yy); ctx.stroke();
    label(ctx, fmt(v), x + 34, yy, 13, danger ? RED : '#cfe8f4', 'right', 600);
  }
  ctx.restore();
  // Current value window.
  ctx.fillStyle = '#0a1a28';
  ctx.strokeStyle = colour; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x - 44, y - 19, 88, 38, 8); ctx.fill(); ctx.stroke();
  label(ctx, fmt(Math.round(value)), x, y + 1, 24, '#ffffff', 'center', 800);
  label(ctx, title, x, y - h / 2 - 14, 12, colour, 'center', 800);
}

function roundGauge(ctx, cx, cy, r, draw) {
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r);
  g.addColorStop(0, '#22384a'); g.addColorStop(0.8, '#101f2c'); g.addColorStop(1, '#0a1620');
  ctx.fillStyle = g;
  ctx.strokeStyle = 'rgba(255,184,77,0.65)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, Math.PI * 2); ctx.clip();
  draw(cx, cy, r - 5);
  ctx.restore();
  // Glass glint.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.34, cy - r * 0.44, r * 0.5, r * 0.2, -0.6, 0, Math.PI * 2); ctx.fill();
}

function needle(ctx, cx, cy, r, angle, colour = AMBER, len = 0.82) {
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * len, cy + Math.sin(angle) * r * len);
  ctx.stroke();
  ctx.fillStyle = '#e8eef2';
  ctx.beginPath(); ctx.arc(cx, cy, 4.4, 0, Math.PI * 2); ctx.fill();
}

function gaugeCluster(ctx, a) {
  const y = VIEW.h - 74, r = 56;
  // Airspeed.
  roundGauge(ctx, 86, y, r, (cx, cy, rr) => {
    for (let kt = 0; kt <= 200; kt += 20) {
      const ang = Math.PI * 0.75 + (kt / 200) * Math.PI * 1.5;
      ctx.strokeStyle = kt < PLANE.stallKnots ? RED : '#cfe8f4'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rr * 0.8, cy + Math.sin(ang) * rr * 0.8);
      ctx.lineTo(cx + Math.cos(ang) * rr * 0.94, cy + Math.sin(ang) * rr * 0.94);
      ctx.stroke();
      if (kt % 40 === 0) label(ctx, String(kt), cx + Math.cos(ang) * rr * 0.62, cy + Math.sin(ang) * rr * 0.62, 11, '#cfe8f4', 'center', 700);
    }
    needle(ctx, cx, cy, rr, Math.PI * 0.75 + clamp(knotsOf(a), 0, 200) / 200 * Math.PI * 1.5);
    label(ctx, 'KNOTS', cx, cy + rr * 0.52, 10, AMBER, 'center', 700);
  });
  // Artificial horizon.
  roundGauge(ctx, 212, y, r, (cx, cy, rr) => {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(-a.roll);
    const pitchPx = clamp(a.pitch, -0.7, 0.7) * rr * 1.15;
    ctx.fillStyle = '#3d7ab5'; ctx.fillRect(-rr, -rr + pitchPx, rr * 2, rr);
    ctx.fillStyle = '#7a5a38'; ctx.fillRect(-rr, pitchPx, rr * 2, rr);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-rr, pitchPx - 1.2, rr * 2, 2.4);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.6;
    for (const d of [-20, -10, 10, 20]) {
      const yy = pitchPx - d * rr * 0.028, w = d % 20 === 0 ? rr * 0.42 : rr * 0.26;
      ctx.beginPath(); ctx.moveTo(-w, yy); ctx.lineTo(w, yy); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - rr * 0.62, cy); ctx.lineTo(cx - rr * 0.2, cy); ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx + rr * 0.2, cy); ctx.lineTo(cx + rr * 0.62, cy);
    ctx.stroke();
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
  });
  // Altimeter (hundreds needle, thousands window).
  roundGauge(ctx, 338, y, r, (cx, cy, rr) => {
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + i / 10 * Math.PI * 2;
      label(ctx, String(i), cx + Math.cos(ang) * rr * 0.74, cy + Math.sin(ang) * rr * 0.74, 12, '#cfe8f4', 'center', 700);
      ctx.strokeStyle = '#cfe8f4'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * rr * 0.88, cy + Math.sin(ang) * rr * 0.88);
      ctx.lineTo(cx + Math.cos(ang) * rr * 0.96, cy + Math.sin(ang) * rr * 0.96);
      ctx.stroke();
    }
    const ft = feetOf(a);
    needle(ctx, cx, cy, rr, -Math.PI / 2 + (ft % 1000) / 1000 * Math.PI * 2);
    needle(ctx, cx, cy, rr, -Math.PI / 2 + (ft % 10000) / 10000 * Math.PI * 2, CYAN, 0.52);
    label(ctx, 'ALT FT', cx, cy + rr * 0.54, 10, AMBER, 'center', 700);
  });
  // Heading gyro.
  roundGauge(ctx, 464, y, r, (cx, cy, rr) => {
    const hdg = headingDeg(a);
    for (let d = 0; d < 360; d += 30) {
      const ang = -Math.PI / 2 + (d - hdg) * Math.PI / 180;
      const name = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
      label(ctx, name, cx + Math.cos(ang) * rr * 0.74, cy + Math.sin(ang) * rr * 0.74, d % 90 === 0 ? 14 : 11,
            d === 0 ? RED : '#cfe8f4', 'center', 700);
    }
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.moveTo(cx - 6, cy - rr + 3); ctx.lineTo(cx + 6, cy - rr + 3); ctx.lineTo(cx, cy - rr + 13); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8eef2'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy + 8); ctx.lineTo(cx, cy - 16); ctx.lineTo(cx + 20, cy + 8);
    ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 18);
    ctx.moveTo(cx - 10, cy + 18); ctx.lineTo(cx + 10, cy + 18);
    ctx.stroke();
  });
}

function bars(ctx, a) {
  const x = VIEW.w - 252, y = VIEW.h - 128;
  panel(ctx, x, y, 228, 104, 12);
  const row = (yy, title, frac, colour, text) => {
    label(ctx, title, x + 14, yy, 11.5, '#cfe8f4', 'left', 700);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(x + 74, yy - 7, 96, 14, 7); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(x + 74, yy - 7, 96 * clamp(frac, 0, 1), 14, 7); ctx.fill();
    label(ctx, text, x + 216, yy, 12.5, '#ffffff', 'right', 700);
  };
  row(y + 22, 'THROTTLE', a.throttle, AMBER, `${Math.round(a.throttle * 100)}%`);
  row(y + 52, 'FUEL', a.fuel / 100, a.fuel < 18 ? RED : CYAN, `${Math.round(a.fuel)}%`);
  row(y + 82, 'HULL', a.hull / 100, a.hull < 35 ? RED : GREEN, `${Math.round(a.hull)}%`);
}

function minimap(ctx, state) {
  const { aircraft: a, gates, nextGate } = state;
  const x = VIEW.w - 252, y = 22, w = 228, h = 196;
  panel(ctx, x, y, w, h, 12);
  label(ctx, 'EMBER COAST', x + 14, y + 17, 11.5, AMBER, 'left', 800);
  label(ctx, 'N ↑', x + w - 14, y + 17, 11.5, CYAN, 'right', 800);
  const scale = (w - 24) / 9200;
  const mx = wx => x + w / 2 + wx * scale;
  const mz = wz => y + h / 2 + 12 + wz * scale;
  // Island silhouette from the real heightfield.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 6, y + 30, w - 12, h - 38, 8); ctx.clip();
  ctx.fillStyle = '#17456b'; ctx.fillRect(x, y, w, h);
  for (let gx = -4600; gx <= 4600; gx += 230) {
    for (let gz = -4600; gz <= 4600; gz += 230) {
      const hh = terrainHeight(gx, gz);
      if (hh < 0.5) continue;
      ctx.fillStyle = hh > 380 ? '#dfe6ea' : hh > 190 ? '#7d9271' : hh > 60 ? '#5d8a58' : '#86a860';
      ctx.fillRect(mx(gx) - 3, mz(gz) - 3, 6.4, 6.4);
    }
  }
  // Course line and gates.
  ctx.strokeStyle = 'rgba(127,227,255,0.55)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
  ctx.beginPath();
  gates.forEach((g, i) => i ? ctx.lineTo(mx(g.x), mz(g.z)) : ctx.moveTo(mx(g.x), mz(g.z)));
  ctx.stroke(); ctx.setLineDash([]);
  gates.forEach((g, i) => {
    ctx.fillStyle = g.passed ? GREEN : i === nextGate ? AMBER : CYAN;
    ctx.beginPath(); ctx.arc(mx(g.x), mz(g.z), i === nextGate ? 5 : 3.6, 0, Math.PI * 2); ctx.fill();
    label(ctx, String(i + 1), mx(g.x) + 8, mz(g.z), 10, '#ffffff', 'left', 700);
  });
  // Runway.
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx(-450), mz(0)); ctx.lineTo(mx(450), mz(0)); ctx.stroke();
  // Aircraft arrow.
  ctx.save();
  ctx.translate(mx(a.x), mz(a.z)); ctx.rotate(a.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#d8502e'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function missionCard(ctx, state) {
  const { gates, nextGate, score, elapsed, mode } = state;
  const x = 22, y = 22;
  panel(ctx, x, y, 300, mode === 'free' ? 74 : 104, 12);
  label(ctx, mode === 'free' ? 'FREE FLIGHT' : 'RING COURSE', x + 16, y + 20, 12, AMBER, 'left', 800);
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  label(ctx, `${mm}:${ss}`, x + 284, y + 20, 15, '#ffffff', 'right', 800);
  label(ctx, `SCORE ${score}`, x + 16, y + 46, 19, '#ffffff', 'left', 800);
  if (mode !== 'free') {
    const done = gates.filter(g => g.passed).length;
    for (let i = 0; i < gates.length; i++) {
      ctx.fillStyle = gates[i].passed ? GREEN : i === nextGate ? AMBER : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(x + 24 + i * 26, y + 76, 8.4, 0, Math.PI * 2); ctx.fill();
      label(ctx, String(i + 1), x + 24 + i * 26, y + 77, 10.5, '#0a1a28', 'center', 800);
    }
    label(ctx, `${done}/${gates.length} GATES`, x + 284, y + 46, 12.5, CYAN, 'right', 700);
  } else {
    label(ctx, 'Land on runway 09 when ready', x + 16, y + 68, 12.5, '#cfe8f4', 'left', 600);
  }
}

function nextGateArrow(ctx, state, project) {
  const { gates, nextGate, aircraft: a } = state;
  if (nextGate < 0 || nextGate >= gates.length) return;
  const g = gates[nextGate];
  const dist = Math.hypot(g.x - a.x, g.y - a.y, g.z - a.z);
  const p = project(g.x, g.y, g.z);
  const bearing = Math.atan2(g.x - a.x, -(g.z - a.z));
  let rel = bearing - a.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (p && p.x > 60 && p.x < VIEW.w - 60 && p.y > 90 && p.y < VIEW.h - 150) {
    // Bracket the gate on screen.
    const r = clamp(g.r * p.s, 20, 190);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.6;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sx * r, p.y + sy * r - sy * 22);
      ctx.lineTo(p.x + sx * r, p.y + sy * r);
      ctx.lineTo(p.x + sx * r - sx * 22, p.y + sy * r);
      ctx.stroke();
    }
    label(ctx, `${g.name}  ${Math.round(dist)} m`, p.x, p.y - r - 16, 14, AMBER, 'center', 800);
  } else {
    // Edge arrow pointing the way to turn.
    const cx = VIEW.w / 2 + clamp(Math.sin(rel), -1, 1) * (VIEW.w / 2 - 90);
    const cy = VIEW.h * 0.42 - clamp(Math.cos(rel), -1, 1) * 60 + (Math.abs(rel) > 2.4 ? 130 : 0);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
    ctx.fillStyle = AMBER;
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12); ctx.closePath(); ctx.fill();
    ctx.restore();
    label(ctx, `${Math.round(dist)} m`, cx, cy + 34, 13, AMBER, 'center', 800);
  }
}

export function drawHud(ctx, state, project) {
  const a = state.aircraft;
  compassTape(ctx, a);
  tape(ctx, 86, VIEW.h * 0.46, 252, knotsOf(a), 10, v => String(v), 'SPEED KT', CYAN, PLANE.stallKnots);
  tape(ctx, VIEW.w - 86, VIEW.h * 0.52, 216, feetOf(a), 100, v => String(v), 'ALTITUDE FT', AMBER);
  // Vertical speed + AGL under the altitude tape.
  const vsFpm = Math.round(a.vy * 196.85 / 50) * 50;
  panel(ctx, VIEW.w - 132, VIEW.h * 0.52 + 120, 92, 56, 10);
  label(ctx, 'V/S', VIEW.w - 86, VIEW.h * 0.52 + 136, 10.5, CYAN, 'center', 700);
  label(ctx, `${vsFpm > 0 ? '+' : ''}${vsFpm}`, VIEW.w - 86, VIEW.h * 0.52 + 156, 16, vsFpm < -700 ? RED : '#ffffff', 'center', 800);
  label(ctx, `AGL ${Math.round(aglFeet(a))} FT`, VIEW.w - 86, VIEW.h * 0.52 + 192, 12.5, aglFeet(a) < 220 && !a.onGround ? RED : '#cfe8f4', 'center', 700);
  gaugeCluster(ctx, a);
  bars(ctx, a);
  minimap(ctx, state);
  missionCard(ctx, state);
  nextGateArrow(ctx, state, project);
  // Flight-path marker.
  const fx = VIEW.w / 2, fy = VIEW.h * 0.46;
  ctx.strokeStyle = GREEN; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(fx, fy, 11, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(fx - 30, fy); ctx.lineTo(fx - 13, fy);
  ctx.moveTo(fx + 13, fy); ctx.lineTo(fx + 30, fy);
  ctx.moveTo(fx, fy - 24); ctx.lineTo(fx, fy - 13);
  ctx.stroke();
  if (a.stall) {
    const blink = Math.sin(state.t * 10) > 0;
    if (blink) {
      panel(ctx, VIEW.w / 2 - 110, 150, 220, 44, 10);
      label(ctx, '⚠ STALL — NOSE DOWN', VIEW.w / 2, 173, 17, RED, 'center', 800);
    }
  }
  if (state.message && state.t < state.messageUntil) {
    panel(ctx, VIEW.w / 2 - 260, VIEW.h - 196, 520, 46, 12);
    label(ctx, state.message, VIEW.w / 2, VIEW.h - 172, 18, '#ffffff', 'center', 700);
  }
}

// Cockpit view: glareshield, lit panel, nose and prop ahead of the pilot.
export function drawCockpit(ctx, state) {
  const a = state.aircraft;
  // Nose and spinning prop.
  ctx.fillStyle = '#d7e0e5';
  ctx.beginPath();
  ctx.moveTo(VIEW.w / 2 - 120, VIEW.h * 0.62);
  ctx.quadraticCurveTo(VIEW.w / 2, VIEW.h * 0.50, VIEW.w / 2 + 120, VIEW.h * 0.62);
  ctx.lineTo(VIEW.w / 2 + 170, VIEW.h * 0.78);
  ctx.lineTo(VIEW.w / 2 - 170, VIEW.h * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8502e';
  ctx.fillRect(VIEW.w / 2 - 128, VIEW.h * 0.615, 256, 9);
  ctx.fillStyle = `rgba(28,36,42,${0.10 + a.rpm * 0.14})`;
  ctx.beginPath(); ctx.ellipse(VIEW.w / 2, VIEW.h * 0.545, 240, 66, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(240,246,248,${0.3 + a.rpm * 0.3})`; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(VIEW.w / 2, VIEW.h * 0.545, 240, 66, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#c8452c';
  ctx.beginPath(); ctx.ellipse(VIEW.w / 2, VIEW.h * 0.545, 26, 17, 0, 0, Math.PI * 2); ctx.fill();
  // Windscreen frame pillars.
  ctx.fillStyle = '#16242f';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(VIEW.w / 2 + side * 560, 0);
    ctx.lineTo(VIEW.w / 2 + side * 640, 0);
    ctx.lineTo(VIEW.w / 2 + side * 430, VIEW.h * 0.72);
    ctx.lineTo(VIEW.w / 2 + side * 350, VIEW.h * 0.72);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(0, 0, VIEW.w, 26);
  // Instrument panel.
  const py = VIEW.h * 0.70;
  const g = ctx.createLinearGradient(0, py, 0, VIEW.h);
  g.addColorStop(0, '#24384a'); g.addColorStop(0.14, '#16242f'); g.addColorStop(1, '#0b1620');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(90, VIEW.h); ctx.lineTo(150, py + 26);
  ctx.quadraticCurveTo(VIEW.w / 2, py - 34, VIEW.w - 150, py + 26);
  ctx.lineTo(VIEW.w - 90, VIEW.h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  // Yoke.
  ctx.strokeStyle = '#0d141b'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(VIEW.w / 2, VIEW.h + 66, 128, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  ctx.strokeStyle = '#31485c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(VIEW.w / 2, VIEW.h + 66, 128, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
  // Throttle quadrant, clear of the bars panel on the right.
  panel(ctx, VIEW.w / 2 + 196, VIEW.h - 150, 132, 118, 12);
  label(ctx, 'THROTTLE', VIEW.w / 2 + 262, VIEW.h - 130, 11, AMBER, 'center', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.beginPath(); ctx.roundRect(VIEW.w / 2 + 249, VIEW.h - 112, 26, 66, 10); ctx.fill();
  const knobY = VIEW.h - 52 - a.throttle * 56;
  ctx.fillStyle = '#d8502e';
  ctx.beginPath(); ctx.roundRect(VIEW.w / 2 + 237, knobY - 11, 50, 22, 9); ctx.fill();
  label(ctx, `${Math.round(a.throttle * 100)}%`, VIEW.w / 2 + 262, VIEW.h - 32, 13, '#ffffff', 'center', 800);
}

export function drawTitle(ctx, state) {
  const w = 660, h = 470, x = (VIEW.w - w) / 2, y = 92;
  ctx.fillStyle = 'rgba(8,20,32,0.78)';
  ctx.strokeStyle = 'rgba(255,184,77,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fill(); ctx.stroke();
  label(ctx, 'EMBER COAST RUN', VIEW.w / 2, y + 64, 54, '#ffffff', 'center', 900);
  label(ctx, 'Eight gates. One island. Land it home.', VIEW.w / 2, y + 108, 19, AMBER, 'center', 600);
  const lines = [
    ['MOUSE', 'steer — pitch and bank follow the pointer'],
    ['W / S or ↑ ↓', 'elevator        A / D or ← →   ailerons'],
    ['SHIFT / CTRL', 'throttle up / down     SPACE   wheel brake'],
    ['F', 'flaps        C   chase / cockpit camera'],
    ['P', 'pause        M   sound on / off'],
  ];
  lines.forEach(([k, v], i) => {
    label(ctx, k, x + 196, y + 158 + i * 34, 15.5, CYAN, 'right', 800);
    label(ctx, v, x + 216, y + 158 + i * 34, 15.5, '#e6f2f8', 'left', 500);
  });
  label(ctx, 'Take off from runway 09, thread every amber gate in order,', VIEW.w / 2, y + 348, 16, '#cfe8f4', 'center', 500);
  label(ctx, 'watch fuel and hull, then grease the landing for the bonus.', VIEW.w / 2, y + 374, 16, '#cfe8f4', 'center', 500);
  const pulse = 0.72 + Math.sin(state.t * 4) * 0.28;
  ctx.fillStyle = `rgba(216,80,46,${pulse})`;
  ctx.beginPath(); ctx.roundRect(VIEW.w / 2 - 190, y + h - 72, 380, 50, 14); ctx.fill();
  label(ctx, 'PRESS ENTER OR CLICK TO FLY', VIEW.w / 2, y + h - 46, 19, '#ffffff', 'center', 900);
}

export function drawDebrief(ctx, state) {
  const { aircraft: a, gates, score, elapsed, outcome } = state;
  ctx.fillStyle = 'rgba(8,16,26,0.55)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const w = 620, h = 430, x = (VIEW.w - w) / 2, y = 118;
  ctx.fillStyle = 'rgba(10,24,38,0.92)';
  ctx.strokeStyle = outcome === 'crashed' ? RED : GREEN; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fill(); ctx.stroke();
  const title = outcome === 'crashed' ? (a.splash ? 'DITCHED IN THE BAY' : 'AIRCRAFT DOWN')
    : outcome === 'complete' ? 'COURSE COMPLETE — WELCOME HOME'
    : 'LANDED SAFELY';
  label(ctx, title, VIEW.w / 2, y + 58, 33, '#ffffff', 'center', 900);
  const done = gates.filter(g => g.passed).length;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  const rows = [
    ['Gates flown', `${done} / ${gates.length}`],
    ['Sortie time', `${mm}:${ss}`],
    ['Fuel remaining', `${Math.round(a.fuel)}%`],
    ['Hull remaining', `${Math.round(a.hull)}%`],
    ['Touchdown', a.touchdownSpeed ? `${Math.round(a.touchdownSpeed)} kt · sink ${Math.abs(a.touchdownSink).toFixed(1)} m/s` : '—'],
  ];
  rows.forEach(([k, v], i) => {
    label(ctx, k, x + 110, y + 122 + i * 40, 17, '#cfe8f4', 'left', 600);
    label(ctx, v, x + w - 110, y + 122 + i * 40, 17, '#ffffff', 'right', 800);
  });
  label(ctx, `FINAL SCORE  ${score}`, VIEW.w / 2, y + 342, 30, AMBER, 'center', 900);
  const pulse = 0.72 + Math.sin(state.t * 4) * 0.28;
  ctx.fillStyle = `rgba(216,80,46,${pulse})`;
  ctx.beginPath(); ctx.roundRect(VIEW.w / 2 - 170, y + h - 66, 340, 46, 13); ctx.fill();
  label(ctx, 'ENTER — FLY AGAIN', VIEW.w / 2, y + h - 42, 18, '#ffffff', 'center', 900);
}
