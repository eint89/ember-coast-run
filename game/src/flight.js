// Flight model: a forgiving but honest light aircraft.
// Throttle sets thrust, pitch trades speed for height, bank turns the nose,
// and below stall speed the wing lets go. Fuel and hull turn a joyride
// into a sortie with decisions.

import { terrainHeight, WORLD } from './world.js';

export const PLANE = {
  stallKnots: 52,
  cruiseKnots: 128,
  maxKnots: 196,
  rotateKnots: 62,
};

export function newAircraft() {
  return {
    x: -520, y: 16, z: 0,            // lined up on runway 09, brakes held
    heading: Math.PI / 2,            // radians, 0 = north, clockwise
    pitch: 0, roll: 0,
    speed: 0,                        // metres per second
    vy: 0,
    throttle: 0, rpm: 0.12,
    fuel: 100, hull: 100,
    onGround: true, airborneOnce: false,
    gForce: 1, stall: false, buffet: 0,
    propAngle: 0, gearDown: true, flaps: 0,
    crashed: false, landed: false, splash: false,
    touchdownSink: 0, touchdownSpeed: 0,
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

// controls: { pitchIn, rollIn, throttleDelta, brake } each roughly -1..1
export function stepFlight(a, controls, dt, events) {
  if (a.crashed) { a.speed = Math.max(0, a.speed - 26 * dt); a.rpm *= 0.94; return; }
  const knots = a.speed * 1.94384;

  // --- engine -------------------------------------------------------------
  a.throttle = clamp(a.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (a.fuel <= 0) a.throttle = 0;
  a.rpm = lerp(a.rpm, 0.12 + a.throttle * 0.88, 1 - Math.exp(-dt * 1.6));
  a.fuel = Math.max(0, a.fuel - dt * (0.10 + a.throttle * 0.42));
  a.propAngle += dt * (6 + a.rpm * 95);

  // --- attitude -----------------------------------------------------------
  const authority = clamp(a.speed / 34, 0.25, 1);       // controls bite with airflow
  const targetRoll = controls.rollIn * 1.15;            // up to ~66 degrees
  a.roll = lerp(a.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
  const pitchRate = controls.pitchIn * 0.62 * authority;
  a.pitch = clamp(a.pitch + pitchRate * dt, -0.72, 0.62);
  if (Math.abs(controls.pitchIn) < 0.04) a.pitch = lerp(a.pitch, 0, 1 - Math.exp(-dt * 0.55));

  // Coordinated turn: bank swings the heading, faster when slow.
  if (!a.onGround) {
    const turnRate = Math.tan(clamp(a.roll, -1.2, 1.2)) * 9.81 / Math.max(24, a.speed);
    a.heading += turnRate * dt;
  } else if (a.speed > 4) {
    a.heading += controls.rollIn * 0.16 * dt * clamp(a.speed / 18, 0, 1);  // nose-wheel steering
  }

  // --- energy -------------------------------------------------------------
  const thrust = a.rpm * 7.4;                            // m/s^2 at full power
  const drag = 0.00078 * a.speed * a.speed + (controls.brake ? 3.4 : 0)
             + a.flaps * 0.55 + Math.abs(Math.sin(a.roll)) * 0.35;
  const gravityAlong = -Math.sin(a.pitch) * 9.81;
  a.speed = clamp(a.speed + (thrust - drag + gravityAlong * 0.82) * dt, 0, 112);

  // --- vertical -----------------------------------------------------------
  a.stall = !a.onGround && knots < PLANE.stallKnots && a.speed > 6;
  a.buffet = a.stall ? Math.min(1, a.buffet + dt * 3) : Math.max(0, a.buffet - dt * 4);
  const liftFactor = clamp((knots - 30) / 46, 0, 1.25);
  let climb = Math.sin(a.pitch) * a.speed * liftFactor;
  if (a.stall) climb -= (PLANE.stallKnots - knots) * 0.34;
  if (Math.abs(a.roll) > 0.9) climb -= (Math.abs(a.roll) - 0.9) * 6.5;  // steep bank sinks
  a.vy = lerp(a.vy, climb, 1 - Math.exp(-dt * 2.2));
  a.gForce = lerp(a.gForce, 1 / Math.max(0.34, Math.cos(a.roll)) + pitchRate * a.speed * 0.012,
                  1 - Math.exp(-dt * 5));

  // --- move ---------------------------------------------------------------
  const windRad = (WORLD.wind.fromDeg + 180) * Math.PI / 180;
  const windMs = WORLD.wind.knots * 0.514;
  a.x += (Math.sin(a.heading) * Math.cos(a.pitch) * a.speed + Math.sin(windRad) * windMs * (a.onGround ? 0 : 1)) * dt;
  a.z += (-Math.cos(a.heading) * Math.cos(a.pitch) * a.speed - Math.cos(windRad) * windMs * (a.onGround ? 0 : 1)) * dt;
  a.y += a.vy * dt;

  // --- ground -------------------------------------------------------------
  const ground = Math.max(terrainHeight(a.x, a.z), WORLD.seaLevel);
  const floorY = ground + 2.1;
  if (a.y <= floorY) {
    const wasAirborne = !a.onGround;
    a.touchdownSink = a.vy;
    a.touchdownSpeed = knots;
    a.y = floorY;
    if (wasAirborne) {
      const onRunway = Math.abs(a.x) < 470 && Math.abs(a.z) < 30;
      const aligned = Math.abs(Math.sin(a.heading)) > 0.94;
      const gentle = a.vy > -3.4 && knots < 96;
      if (ground <= WORLD.seaLevel + 0.5 && terrainHeight(a.x, a.z) < 0) {
        a.crashed = true; a.splash = true; events.push('splash');
      } else if (a.vy < -7.5 || knots > 150 || Math.abs(a.roll) > 0.62) {
        a.crashed = true; events.push('crash');
      } else {
        if (!gentle) { a.hull -= Math.min(46, (-a.vy - 3.4) * 9 + Math.max(0, knots - 96) * 0.5); events.push('hard-landing'); }
        else events.push(onRunway && aligned ? 'landing' : 'field-landing');
        if (a.hull <= 0) { a.crashed = true; events.push('crash'); }
        a.landed = onRunway && aligned && a.airborneOnce;
      }
      a.roll = lerp(a.roll, 0, 0.7);
      a.pitch = Math.max(0, a.pitch * 0.4);
    }
    a.vy = 0;
    a.onGround = true;
    if (knots < PLANE.rotateKnots || a.pitch < 0.10) {
      // rolling: friction, and no climb until rotation speed with back-pressure
      a.speed = Math.max(0, a.speed - (controls.brake ? 7.5 : 0.55) * dt);
      if (a.throttle > 0.6) a.speed += (thrust - 1.1) * dt;
    } else {
      a.onGround = false;
      a.airborneOnce = true;
      a.landed = false;
      a.vy = 1.6;
      events.push('liftoff');
    }
  } else {
    if (a.onGround && a.airborneOnce === false && a.speed > 12) events.push('liftoff');
    a.onGround = false;
    if (a.y > ground + 26) a.airborneOnce = true;
  }
  if (a.y > 2400) { a.y = 2400; a.vy = Math.min(a.vy, 0); }
}

export function headingDeg(a) {
  let d = a.heading * 180 / Math.PI % 360;
  if (d < 0) d += 360;
  return d;
}

export function knotsOf(a) { return a.speed * 1.94384; }
export function feetOf(a) { return Math.max(0, a.y * 3.28084); }
export function aglFeet(a) {
  return Math.max(0, (a.y - Math.max(terrainHeight(a.x, a.z), 0)) * 3.28084);
}
