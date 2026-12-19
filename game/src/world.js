// Ember Coast: the island, its airfield, the ring course and the weather.
// Everything here is deterministic: the same seed always builds the same coast,
// so a sortie can be replayed, practised and compared fairly.

export const WORLD = {
  seaLevel: 0,
  islandRadius: 5200,          // metres from island centre to open sea
  runway: { x: 0, z: 0, headingDeg: 90, length: 900, width: 46 },
  wind: { fromDeg: 250, knots: 7 },
};

function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, z, octaves) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise(x * freq, z * freq);
    norm += amp; amp *= 0.52; freq *= 2.13;
  }
  return sum / norm;
}

// Terrain height in metres. A volcanic island: a high ridge inland to the
// north-west, farmland and a harbour town on the south coast, and the
// airfield flattened into the coastal plain.
export function terrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const falloff = Math.max(0, 1 - dist / WORLD.islandRadius);
  const ridge = Math.pow(fbm(x / 1500 + 7.3, z / 1500 + 2.9, 4), 1.6);
  let h = -26 + falloff * falloff * 620 * ridge + falloff * 46 * fbm(x / 420, z / 420, 3);
  // Flatten the airfield plateau and its approach fans.
  const rw = WORLD.runway;
  const along = Math.abs(x - rw.x), across = Math.abs(z - rw.z);
  const pad = smoothstep(1500, 620, along) * smoothstep(720, 300, across);
  h = h * (1 - pad) + 14 * pad;
  // Carve the harbour bay south of the field.
  const bay = smoothstep(900, 260, Math.hypot(x - 1150, z - 1650));
  h = h * (1 - bay * 0.9) + (-14) * bay * 0.9;
  return h;
}

function smoothstep(edge0, edge1, v) {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function groundColour(x, z, h, slope) {
  // Returns [r,g,b] for a terrain vertex: sand, pasture, forest, rock, snow,
  // with field patchwork on the low flat land near the coast.
  if (h < 1.2) return [216, 196, 146];                       // wet sand
  if (h < 5) return [232, 214, 160];                         // dry beach
  const patch = hash2(Math.floor(x / 260), Math.floor(z / 260));
  let base;
  if (h < 60 && slope < 0.24) {
    base = patch < 0.34 ? [148, 176, 92]                     // wheat field
         : patch < 0.62 ? [104, 158, 84]                     // pasture
         : patch < 0.82 ? [86, 138, 78]                      // young crop
         : [168, 150, 96];                                   // fallow
  } else if (h < 210) {
    base = patch < 0.5 ? [72, 128, 74] : [60, 114, 68];      // forest
  } else if (h < 360) {
    base = [104, 116, 88];                                   // moor
  } else if (h < 470) {
    base = [128, 122, 116];                                  // rock
  } else {
    base = [238, 242, 246];                                  // snow cap
  }
  if (slope > 0.55 && h > 40) base = [120, 112, 104];        // cliff face
  const grain = 0.94 + hash2(Math.floor(x / 47), Math.floor(z / 47)) * 0.12;
  return [base[0] * grain, base[1] * grain, base[2] * grain];
}

// The ring course: eight gates that teach climb, bank, descent and a final
// low pass over the harbour before turning home to land.
export function buildCourse() {
  const gates = [
    { x: 1500, y: 150, z: -180, r: 42, name: 'Departure Gate' },
    { x: 2650, y: 260, z: -950, r: 40, name: 'East Headland' },
    { x: 2350, y: 420, z: -2250, r: 38, name: 'Ridge Climb' },
    { x: 750, y: 540, z: -2950, r: 38, name: 'Summit Shoulder' },
    { x: -1150, y: 470, z: -2450, r: 40, name: 'West Descent' },
    { x: -2350, y: 300, z: -1150, r: 42, name: 'Pine Valley' },
    { x: -1900, y: 170, z: 650, r: 44, name: 'Coast Turn' },
    { x: -450, y: 105, z: 1450, r: 46, name: 'Harbour Final' },
  ];
  for (let i = 0; i < gates.length; i++) {
    const prev = gates[(i + gates.length - 1) % gates.length];
    const next = gates[(i + 1) % gates.length];
    // Gate faces along the course direction so the pilot flies through it.
    gates[i].yaw = Math.atan2(next.x - prev.x, -(next.z - prev.z));
    gates[i].passed = false;
    gates[i].flash = 0;
  }
  return gates;
}

// Villages, a lighthouse and scattered pines give the coast its scale.
export function buildScenery() {
  const items = [];
  const town = (cx, cz, n, spread, seed) => {
    for (let i = 0; i < n; i++) {
      const a = hash2(seed + i, 3.1) * Math.PI * 2;
      const d = Math.sqrt(hash2(seed + i, 7.7)) * spread;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 90) continue;
      items.push({ kind: 'house', x, z, y: h, rot: hash2(seed + i, 1.3) * Math.PI,
                   w: 16 + hash2(seed + i, 5.9) * 14, tall: 9 + hash2(seed + i, 8.4) * 9,
                   tone: hash2(seed + i, 2.2) });
    }
  };
  town(1180, 1180, 90, 430, 11);      // harbour town
  town(-1650, 950, 46, 320, 23);      // west village
  town(420, -1350, 34, 280, 37);      // ridge hamlet
  items.push({ kind: 'lighthouse', x: 2980, z: 420, y: terrainHeight(2980, 420), rot: 0, w: 14, tall: 64, tone: 0.5 });
  items.push({ kind: 'tower', x: -260, z: -190, y: terrainHeight(-260, -190), rot: 0.4, w: 18, tall: 34, tone: 0.3 });
  for (let i = 0; i < 900; i++) {
    const x = (hash2(i, 13.7) - 0.5) * 9200;
    const z = (hash2(i, 17.3) - 0.5) * 9200;
    const h = terrainHeight(x, z);
    if (h < 18 || h > 300) continue;
    if (Math.abs(x) < 620 && Math.abs(z) < 260) continue;   // keep the field clear
    items.push({ kind: 'pine', x, z, y: h, rot: hash2(i, 4.4) * Math.PI, w: 9 + hash2(i, 6.1) * 7,
                 tall: 20 + hash2(i, 9.2) * 18, tone: hash2(i, 3.3) });
  }
  return items;
}

export function buildClouds() {
  const clouds = [];
  for (let i = 0; i < 70; i++) {
    clouds.push({
      x: (hash2(i, 21.5) - 0.5) * 16000,
      z: (hash2(i, 23.9) - 0.5) * 16000,
      y: 780 + hash2(i, 27.1) * 520,
      r: 260 + hash2(i, 29.3) * 520,
      puffs: 5 + Math.floor(hash2(i, 31.7) * 5),
      seed: i * 1.618,
    });
  }
  return clouds;
}

export const MISSIONS = [
  { id: 'course', title: 'Ember Coast Ring Course',
    brief: 'Fly all 8 gates in order, then land back on runway 09. Fuel is generous; hull is not.' },
  { id: 'free', title: 'Free Flight',
    brief: 'No gates, no clock. Explore the island and land when you like.' },
];
