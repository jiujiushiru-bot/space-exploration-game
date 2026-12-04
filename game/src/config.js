// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  accel: 460,
  maxSpeed: 300,
  damping: 0.55,
  invulnerable: 1.5,
  fuelBurn: 7, // per second while thrusting
  solarTrickle: 0.8, // per second while not thrusting
};

export const HULL_MAX = 3;

export const FUEL_MAX = 100;
export const OXYGEN_MAX = 100;
export const OXYGEN_DRAIN = 0.85; // per second
export const OXYGEN_REFILL = 25; // per second near a habitable planet or the station
export const FUEL_REFILL = 30; // per second docked at the station while holding E
export const SUFFOCATE_EVERY = 3; // seconds without oxygen before losing 1 hull

export const HARVEST_TIME = 0.9; // seconds of holding E near a planet per crystal
export const HARVEST_RADIUS = 70; // beyond the planet's radius
export const HARVEST_POINTS = 25;
export const FLOATER_POINTS = 10;
export const MISSION_BONUS = 100; // times the sector

export const ASTEROID = {
  max: 16,
  baseCount: 6,
  perSector: 1,
  maxCount: 14,
  minSpeed: 36,
  speedPerSector: 9,
  minRadius: 14,
  maxRadius: 34,
};

export const FLOATER_COUNT = 6;

export const PLANETS = [
  { name: 'Aurelia', kind: 'habitable', x: 300, y: 215, r: 62, base: '#2fae6e', dark: '#14532f', glow: '#4ade80', crystals: 4, habitable: true },
  { name: 'Kepler-9b', kind: 'gas', x: 985, y: 175, r: 76, base: '#e8963c', dark: '#7c3f10', glow: '#fbbf24', crystals: 4, ring: true },
  { name: 'Glacies', kind: 'ice', x: 1060, y: 520, r: 50, base: '#a5d8f5', dark: '#3b6f92', glow: '#bae6fd', crystals: 3 },
  { name: 'Pyra', kind: 'lava', x: 225, y: 545, r: 54, base: '#ef4444', dark: '#7f1d1d', glow: '#f97316', crystals: 3 },
  { name: 'Ferrum', kind: 'rocky', x: 640, y: 400, r: 44, base: '#a8a29e', dark: '#57534e', glow: '#d6d3d1', crystals: 3 },
];

export const STATION = { name: 'HELIOS STATION', x: 640, y: 108, r: 30 };

export const PALETTE = {
  backdrop: '#04060f',
  skyTop: '#070b1e',
  skyBottom: '#0d1233',
  text: '#eef1f5',
  muted: '#9aa3b8',
  gold: '#f2c94c',
  cyan: '#67e8f9',
  fuel: '#4ade80',
  oxygen: '#38bdf8',
  danger: '#f87171',
  panel: 'rgba(10, 16, 38, 0.88)',
  panelBorder: 'rgba(103, 232, 249, 0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'stellar-drift.best';
