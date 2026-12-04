// The screenshot scenes behind ?shot=start|play|collect|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot (thrust
// toward the mission planet or the nearest crystal, dodge asteroids by repulsion, hold E to
// harvest when in range), so the frame is what a short game really looks like and the same seed
// always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_HARVEST, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const COLLECT_LIMIT_SECONDS = 60;
const END_LIMIT_SECONDS = 600;
const MAX_SPEED = 240;

function nearestFloater(state) {
  let best = null;
  let bestD = Infinity;
  for (const f of state.floaters) {
    if (!f.active) continue;
    const dx = f.x - state.ship.x;
    const dy = f.y - state.ship.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = f; }
  }
  return best;
}

function nearestAsteroid(state) {
  let best = null;
  let bestD = Infinity;
  for (const a of state.asteroids) {
    if (!a.active) continue;
    const dx = a.x - state.ship.x;
    const dy = a.y - state.ship.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

/**
 * Steer the ship: desired velocity toward `target` (or a gentle press onto the mission planet's
 * surface to hold harvest range), pushed away from nearby asteroids unless `mode` is 'end'.
 * Returns { tx, ty, interact } for world.step.
 */
function autopilot(state, world, mode) {
  const ship = state.ship;
  let tx = 0;
  let ty = 0;
  let interact = false;
  const suicidal = mode === 'end';

  const mission = world.mission();
  const planet = world.targetPlanet();
  const pd = Math.hypot(planet.x - ship.x, planet.y - ship.y);
  const lowFuel = state.fuel < 35;
  const station = state.station;
  const sd = Math.hypot(station.x - ship.x, station.y - ship.y);

  // Pick a destination: the station when fuel is low; in 'collect' the mission planet, always;
  // in 'play' the mission planet when it is near, else the nearest floating crystal.
  let dest = null;
  let press = false; // press gently onto the planet instead of stopping dead
  if (suicidal) {
    const a = nearestAsteroid(state);
    if (a) dest = a;
  } else if (lowFuel && sd < 500) {
    dest = station;
    press = sd < station.r + 60;
    if (press) interact = true;
  } else if (mode === 'collect' || pd < 550) {
    dest = planet;
    press = pd < planet.r + 55;
    if (press) interact = planet.crystalsLeft > 0;
  } else {
    const f = nearestFloater(state);
    dest = f && Math.hypot(f.x - ship.x, f.y - ship.y) < 420 ? f : planet;
    if (dest === planet) press = pd < planet.r + 55;
    if (press) interact = planet.crystalsLeft > 0;
  }

  let dvx = 0;
  let dvy = 0;
  if (dest) {
    const d = Math.hypot(dest.x - ship.x, dest.y - ship.y) || 1;
    // Pressing on: creep toward the surface at 60 px/s so the ship stays parked in harvest
    // range; otherwise cruise at MAX_SPEED.
    const speed = press ? 60 : MAX_SPEED;
    dvx = ((dest.x - ship.x) / d) * speed;
    dvy = ((dest.y - ship.y) / d) * speed;
  }
  if (!suicidal) {
    // Repulsion from asteroids inside 150 px.
    for (const a of state.asteroids) {
      if (!a.active) continue;
      const dx = ship.x - a.x;
      const dy = ship.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < 150) {
        const push = ((150 - d) / 150) * 320;
        dvx += (dx / d) * push;
        dvy += (dy / d) * push;
      }
    }
  }
  const ax = dvx - ship.vx;
  const ay = dvy - ship.vy;
  const mag = Math.hypot(ax, ay);
  if (mag > 40) {
    tx = ax / mag;
    ty = ay / mag;
  }
  return { tx, ty, interact };
}

/**
 * Set `world` to the named scene (start, play, collect or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'collect' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { tx: 0, ty: 0, interact: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'collect') {
    // Fly to the mission planet and hold E until a harvest lands, then linger a few frames so
    // the burst of harvest particles is in the frame.
    for (let index = 0; index < COLLECT_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilot(world.state, world, 'collect'), false);
      if (events & EVENT_HARVEST) {
        for (let extra = 0; extra < 18; extra += 1) {
          world.step(STEP, { tx: 0, ty: 0, interact: false }, false);
        }
        break;
      }
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const mode = name === 'end' ? 'end' : 'play';
  for (let index = 0; index < limit / STEP; index += 1) {
    if (world.step(STEP, autopilot(world.state, world, mode), false) & EVENT_OVER) break;
  }
  const over = world.state.hull === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
