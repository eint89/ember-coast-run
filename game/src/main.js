// Ember Coast Run — entry point.
// States: title (autopilot demo behind the panel), flying, paused, debrief.
// Keyboard and mouse both fly the aircraft; the mouse steers by offset from
// screen centre, the keys trim pitch, bank and throttle directly.

import { buildCourse, buildScenery, buildClouds } from './world.js';
import { newAircraft, stepFlight, knotsOf } from './flight.js';
import { makeCamera, updateCamera, renderScene, VIEW } from './render.js';
import { drawHud, drawCockpit, drawTitle, drawDebrief } from './hud.js';
import { makeAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = makeAudio();

const state = {
  phase: 'title',               // title | flying | paused | debrief
  mode: 'course',               // course | free
  view: 'chase',                // chase | cockpit
  aircraft: newAircraft(),
  gates: buildCourse(),
  scenery: buildScenery(),
  clouds: buildClouds(),
  cam: makeCamera(),
  controls: { pitchIn: 0, rollIn: 0, throttleDelta: 0, brake: false },
  nextGate: 0, score: 0, elapsed: 0, t: 0,
  message: '', messageUntil: 0, outcome: '', demo: true,
};

const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false };

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function say(text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.t + seconds;
}

function resetSortie(demo) {
  state.aircraft = newAircraft();
  state.gates = buildCourse();
  state.nextGate = 0;
  state.score = 0;
  state.elapsed = 0;
  state.outcome = '';
  state.demo = demo;
  if (demo) {
    // Title demo: already airborne over the harbour, flying the course.
    const a = state.aircraft;
    a.x = -1500; a.y = 240; a.z = 1250;
    a.heading = 1.05; a.speed = 58; a.throttle = 0.72; a.rpm = 0.8;
    a.onGround = false; a.airborneOnce = true; a.gearDown = false;
    state.nextGate = 7;
    state.gates.forEach((g, i) => { g.passed = i < 7; });
    state.score = 3500;
  }
  updateCamera(state.cam, state.aircraft, 1, state.view);
}

function startFlight() {
  audio.start();
  resetSortie(false);
  state.phase = 'flying';
  say('Runway 09 clear. SHIFT for full throttle, rotate at 62 kt.', 4.5);
}

// Simple autopilot for the title demo: steer at the next gate, hold height.
function autopilot(a) {
  const g = state.gates[state.nextGate] || { x: 0, y: 160, z: 0 };
  const bearing = Math.atan2(g.x - a.x, -(g.z - a.z));
  let rel = bearing - a.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const climb = Math.max(-0.32, Math.min(0.32, (g.y - a.y) / 420));
  return {
    pitchIn: Math.max(-1, Math.min(1, (climb - a.pitch) * 3.2)),
    rollIn: Math.max(-0.85, Math.min(0.85, rel * 1.5)),
    throttleDelta: a.throttle < 0.72 ? 0.6 : 0,
    brake: false,
  };
}

function readControls() {
  const c = { pitchIn: 0, rollIn: 0, throttleDelta: 0, brake: false };
  if (keys.has('arrowup') || keys.has('w')) c.pitchIn += 1;
  if (keys.has('arrowdown') || keys.has('s')) c.pitchIn -= 1;
  if (keys.has('arrowleft') || keys.has('a')) c.rollIn -= 1;
  if (keys.has('arrowright') || keys.has('d')) c.rollIn += 1;
  if (keys.has('shift')) c.throttleDelta += 1;
  if (keys.has('control')) c.throttleDelta -= 1;
  if (keys.has(' ')) c.brake = true;
  if (mouse.active && c.pitchIn === 0 && c.rollIn === 0) {
    c.rollIn = Math.max(-1, Math.min(1, (mouse.x - 0.5) * 2.6));
    c.pitchIn = Math.max(-1, Math.min(1, (0.5 - mouse.y) * 2.6));
    if (Math.abs(c.rollIn) < 0.06) c.rollIn = 0;
    if (Math.abs(c.pitchIn) < 0.06) c.pitchIn = 0;
  }
  return c;
}

function checkGate(prev, a) {
  if (state.mode !== 'course' || state.nextGate >= state.gates.length) return;
  const g = state.gates[state.nextGate];
  // Signed distance of the aircraft from the gate plane, before and after.
  const nx = Math.sin(g.yaw), nz = -Math.cos(g.yaw);
  const dPrev = (prev.x - g.x) * nx + (prev.z - g.z) * nz;
  const dNow = (a.x - g.x) * nx + (a.z - g.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return;
  const f = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow));
  const cx = prev.x + (a.x - prev.x) * f;
  const cy = prev.y + (a.y - prev.y) * f;
  const cz = prev.z + (a.z - prev.z) * f;
  const off = Math.hypot(cx - g.x, cy - g.y, cz - g.z);
  if (off <= g.r) {
    g.passed = true; g.flash = 1;
    const centreBonus = Math.round((1 - off / g.r) * 250);
    state.score += 500 + centreBonus;
    state.nextGate++;
    audio.gate();
    if (state.nextGate >= state.gates.length) {
      say('All gates flown! Bring her home to runway 09.', 5);
    } else {
      say(`${g.name} clear  +${500 + centreBonus}   Next: ${state.gates[state.nextGate].name}`, 3.4);
    }
  } else if (off <= g.r * 2.1) {
    say(`Missed ${g.name} by ${Math.round(off - g.r)} m — circle back through the amber ring.`, 3.4);
  }
}

function finishSortie(outcome) {
  state.outcome = outcome;
  state.phase = 'debrief';
  const a = state.aircraft;
  if (outcome === 'complete' || outcome === 'landed') {
    const landingBonus = a.touchdownSink > -1.6 ? 600 : a.touchdownSink > -2.6 ? 350 : 150;
    const fuelBonus = Math.round(a.fuel) * 4;
    const timeBonus = Math.max(0, 900 - Math.round(state.elapsed) * 2);
    state.score += landingBonus + fuelBonus + timeBonus;
    audio.fanfare();
  } else {
    audio.crash();
  }
}

function handleEvents(events) {
  const a = state.aircraft;
  for (const ev of events) {
    if (ev === 'liftoff') { say('Airborne. Gear up with G, climb to the amber gate.', 3.4); audio.liftoff(); }
    if (ev === 'landing') {
      audio.touchdown(false);
      if (state.mode === 'course' && state.nextGate >= state.gates.length) finishSortie('complete');
      else if (state.mode === 'free' && a.speed < 4) finishSortie('landed');
      else if (state.mode === 'course') say('Touch-and-go! Gates remain — climb away.', 3.4);
    }
    if (ev === 'field-landing') { audio.touchdown(false); say('Down in a field. Throttle up and take off again, or stop.', 4); }
    if (ev === 'hard-landing') { audio.touchdown(true); say(`Heavy arrival — hull ${Math.round(a.hull)}%.`, 3.6); }
    if (ev === 'crash' || ev === 'splash') finishSortie('crashed');
  }
  // A full stop after landing ends the sortie cleanly.
  if (state.phase === 'flying' && a.onGround && a.airborneOnce && a.speed < 1.2 && a.throttle < 0.05) {
    if (state.mode === 'course' && state.nextGate >= state.gates.length && a.landed) finishSortie('complete');
    else if (state.mode === 'free' && a.landed) finishSortie('landed');
  }
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.t += dt;
  const a = state.aircraft;

  if (state.phase === 'title' || state.phase === 'flying') {
    const controls = state.phase === 'title' ? autopilot(a) : readControls();
    state.controls = controls;
    const prev = { x: a.x, y: a.y, z: a.z };
    const events = [];
    // Two physics substeps keep gate crossing and ground contact honest.
    stepFlight(a, controls, dt / 2, events);
    checkGate(prev, a);
    const prev2 = { x: a.x, y: a.y, z: a.z };
    stepFlight(a, controls, dt / 2, events);
    checkGate(prev2, a);
    if (state.phase === 'flying') {
      state.elapsed += dt;
      handleEvents(events);
      if (a.fuel <= 0 && !a.onGround) say('Fuel exhausted — glide her home.', 4);
    } else if (a.crashed || state.nextGate >= state.gates.length) {
      resetSortie(true);           // loop the demo forever behind the title
    }
    for (const g of state.gates) g.flash = Math.max(0, g.flash - dt * 1.4);
    audio.update(a, dt);
  }
  updateCamera(state.cam, a, dt, state.view);
  const project = renderScene(ctx, {
    cam: state.cam, aircraft: a, gates: state.gates, nextGate: state.nextGate,
    scenery: state.scenery, clouds: state.clouds, t: state.t,
    controls: state.controls, mode: state.view,
  });
  if (state.view === 'cockpit' && state.phase !== 'title') drawCockpit(ctx, state);
  if (state.phase === 'title') {
    drawHud(ctx, state, project);
    drawTitle(ctx, state);
  } else {
    drawHud(ctx, state, project);
    if (state.phase === 'paused') {
      ctx.fillStyle = 'rgba(8,16,26,0.5)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 44px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED — P to resume', VIEW.w / 2, VIEW.h / 2);
    }
    if (state.phase === 'debrief') drawDebrief(ctx, state);
  }
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter' && (state.phase === 'title' || state.phase === 'debrief')) startFlight();
  if (k === 'p' && (state.phase === 'flying' || state.phase === 'paused')) {
    state.phase = state.phase === 'flying' ? 'paused' : 'flying';
  }
  if (k === 'c') { state.view = state.view === 'chase' ? 'cockpit' : 'chase'; say(state.view === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.6); }
  if (k === 'm') say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.6);
  if (k === 'g' && state.phase === 'flying') {
    state.aircraft.gearDown = !state.aircraft.gearDown;
    say(state.aircraft.gearDown ? 'Gear down' : 'Gear up', 1.8);
  }
  if (k === 'f' && state.phase === 'flying') {
    state.aircraft.flaps = state.aircraft.flaps > 0 ? 0 : 1;
    say(state.aircraft.flaps ? 'Flaps down — slower, steeper approach' : 'Flaps up', 1.8);
  }
  if (k === '1' && state.phase === 'title') { state.mode = 'course'; }
  if (k === '2' && state.phase === 'title') { state.mode = 'free'; startFlight(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width;
  mouse.y = (e.clientY - r.top) / r.height;
  mouse.active = true;
});
canvas.addEventListener('mouseleave', () => { mouse.active = false; });
canvas.addEventListener('click', () => {
  if (state.phase === 'title' || state.phase === 'debrief') startFlight();
  else audio.start();
});

// Screenshot staging: ?scene=cover|cockpit|ridge|final places the aircraft in
// a real flying pose so the maker's screenshots are honest renders of play.
const scene = new URLSearchParams(location.search).get('scene');
if (scene) {
  const a = state.aircraft;
  const stage = (x, y, z, heading, speed, next, view) => {
    resetSortie(false);
    Object.assign(state.aircraft, {
      x, y, z, heading, speed, throttle: 0.78, rpm: 0.86,
      onGround: false, airborneOnce: true, gearDown: false, fuel: 82,
    });
    state.nextGate = next;
    state.gates.forEach((g, i) => { g.passed = i < next; });
    state.score = next * 640;
    state.elapsed = 96 + next * 31;
    state.view = view;
    state.phase = 'flying';
    updateCamera(state.cam, state.aircraft, 1, view);
  };
  if (scene === 'cover') stage(2120, 248, -700, 1.08, 58, 1, 'chase');
  if (scene === 'cockpit') stage(-820, 150, 1180, 2.25, 54, 7, 'cockpit');
  if (scene === 'ridge') stage(1650, 505, -2520, -1.05, 63, 3, 'chase');
  if (scene === 'final') stage(-1120, 152, 14, 1.57, 44, 8, 'chase');
  if (scene === 'final') {
    state.aircraft.gearDown = true;
    state.aircraft.flaps = 1;
    state.aircraft.throttle = 0.34;
    state.aircraft.rpm = 0.44;
  }
  state.controls = { pitchIn: 0.1, rollIn: 0.35, throttleDelta: 0, brake: false };
  state.aircraft.roll = 0.38;
  state.aircraft.pitch = 0.06;
} else {
  resetSortie(true);
}
requestAnimationFrame(frame);
