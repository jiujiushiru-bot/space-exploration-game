// The game's rules and state, with no drawing and no browser in it: the ship, the planets and
// the station, drifting asteroids, floating crystals, harvesting, fuel and oxygen, missions and
// score. step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns (fixed pools, reused objects).

import {
  ASTEROID, FIELD, FLOATER_COUNT, FLOATER_POINTS, FUEL_MAX, FUEL_REFILL, HARVEST_POINTS,
  HARVEST_RADIUS, HARVEST_TIME, HULL_MAX, MISSION_BONUS, OXYGEN_DRAIN, OXYGEN_MAX,
  OXYGEN_REFILL, PLANETS, SHIP, STATION, SUFFOCATE_EVERY,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_PICKUP = 2;
export const EVENT_HARVEST = 4;
export const EVENT_MISSION = 8;
export const EVENT_OVER = 16;

const PARTICLE_MAX = 256;
const ASTEROID_MAX = ASTEROID.max;

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createWorld(random) {
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, invulnerable: 0 };
  const planets = PLANETS.map((p) => ({
    ...p,
    crystalsLeft: p.crystals,
    crystalsMax: p.crystals,
    regenTimer: 0,
    // Fixed crater spots, so each planet keeps its face.
    craters: Array.from({ length: 5 }, () => ({
      dx: (random() - 0.5) * p.r * 1.1,
      dy: (random() - 0.5) * p.r * 1.1,
      r: p.r * (0.08 + random() * 0.12),
    })),
  }));
  const station = { ...STATION };
  const asteroids = [];
  for (let i = 0; i < ASTEROID_MAX; i += 1) {
    asteroids.push({
      active: false, x: 0, y: 0, vx: 0, vy: 0, r: 20, rot: 0, vr: 0, respawn: 0,
      verts: Array.from({ length: 9 }, (_, k) => 0.72 + 0.28 * Math.abs(Math.sin(k * 2.7 + i))),
    });
  }
  const floaters = [];
  for (let i = 0; i < FLOATER_COUNT; i += 1) {
    floaters.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, respawn: 0 });
  }
  const particles = [];
  for (let i = 0; i < PARTICLE_MAX; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const missions = PLANETS.map((p, i) => ({ planet: p.name, need: 2 + Math.floor(i / 2), got: 0 }));

  const state = {
    ship, planets, station, asteroids, floaters, particles,
    fuel: FUEL_MAX, oxygen: OXYGEN_MAX, hull: HULL_MAX,
    score: 0, crystals: 0, sector: 1, missionIndex: 0,
    elapsed: 0, harvestT: 0, harvesting: null, suffocateTimer: 0,
    asteroidTimer: 0, flash: 0,
  };

  function mission() {
    return missions[state.missionIndex % missions.length];
  }

  function targetPlanet() {
    const m = mission();
    return planets.find((p) => p.name === m.planet);
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let i = 0; i < PARTICLE_MAX; i += 1) {
      const p = particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = x; p.y = y; p.vx = vx; p.vy = vy;
      p.life = life; p.maxLife = life; p.size = size; p.color = color;
      return;
    }
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const s = speed * (0.3 + random() * 0.7);
      spawnParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + random() * 0.6, 1.5 + random() * 2.5, color);
    }
  }

  function explosion(x, y) {
    burst(x, y, '#f97316', 22, 220);
    burst(x, y, '#f2c94c', 14, 160);
    burst(x, y, '#e5e7eb', 10, 120);
  }

  function randomEdgePoint(margin) {
    const side = Math.floor(random() * 4);
    if (side === 0) return { x: -margin, y: random() * FIELD.height };
    if (side === 1) return { x: FIELD.width + margin, y: random() * FIELD.height };
    if (side === 2) return { x: random() * FIELD.width, y: -margin };
    return { x: random() * FIELD.width, y: FIELD.height + margin };
  }

  function spawnAsteroid(a) {
    const p = randomEdgePoint(50);
    a.active = true;
    a.x = p.x; a.y = p.y;
    const angle = Math.atan2(FIELD.height / 2 - p.y, FIELD.width / 2 - p.x) + (random() - 0.5) * 1.2;
    const speed = ASTEROID.minSpeed + ASTEROID.speedPerSector * (state.sector - 1) + random() * 30;
    a.vx = Math.cos(angle) * speed;
    a.vy = Math.sin(angle) * speed;
    a.r = ASTEROID.minRadius + random() * (ASTEROID.maxRadius - ASTEROID.minRadius);
    a.rot = random() * Math.PI * 2;
    a.vr = (random() - 0.5) * 1.6;
    a.respawn = 0;
  }

  function asteroidTarget() {
    return Math.min(ASTEROID.baseCount + ASTEROID.perSector * (state.sector - 1), ASTEROID.maxCount);
  }

  function spawnFloater(f) {
    f.active = true;
    // Keep clear of planets so a crystal is never buried inside one.
    for (let tries = 0; tries < 12; tries += 1) {
      f.x = 60 + random() * (FIELD.width - 120);
      f.y = 60 + random() * (FIELD.height - 120);
      let clear = true;
      for (const p of planets) if (dist(f.x, f.y, p.x, p.y) < p.r + 50) { clear = false; break; }
      if (clear) break;
    }
    f.vx = (random() - 0.5) * 14;
    f.vy = (random() - 0.5) * 14;
    f.rot = random() * Math.PI * 2;
    f.respawn = 0;
  }

  function reset() {
    ship.x = station.x;
    ship.y = station.y + 110;
    ship.vx = 0; ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    ship.invulnerable = 0;
    for (const p of planets) {
      p.crystalsLeft = p.crystalsMax;
      p.regenTimer = 0;
    }
    for (const a of asteroids) a.active = false;
    for (const f of floaters) spawnFloater(f);
    for (const p of particles) p.active = false;
    state.fuel = FUEL_MAX;
    state.oxygen = OXYGEN_MAX;
    state.hull = HULL_MAX;
    state.score = 0;
    state.crystals = 0;
    state.sector = 1;
    state.missionIndex = 0;
    state.elapsed = 0;
    state.harvestT = 0;
    state.harvesting = null;
    state.suffocateTimer = 0;
    state.asteroidTimer = 0;
    state.flash = 0;
    for (const m of missions) m.got = 0;
    // The first mission's planet is stocked for the full quota.
    const first = targetPlanet();
    first.crystalsLeft = Math.max(first.crystalsLeft, mission().need);
    // A few asteroids are already drifting when play begins.
    let placed = 0;
    for (const a of asteroids) {
      if (placed >= 4) break;
      spawnAsteroid(a);
      a.x = 100 + random() * (FIELD.width - 200);
      a.y = 100 + random() * (FIELD.height - 200);
      placed += 1;
    }
  }

  /**
   * One fixed step. `ctrl` is { tx, ty, interact } (thrust -1..1, harvest/dock held).
   * With `harmless` set (the title screen's backdrop) nothing can hurt or score.
   */
  function step(dt, ctrl, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt);

    // --- ship ---
    const thrusting = (ctrl.tx !== 0 || ctrl.ty !== 0) && state.fuel > 0;
    ship.thrusting = thrusting;
    if (thrusting) {
      ship.vx += ctrl.tx * SHIP.accel * dt;
      ship.vy += ctrl.ty * SHIP.accel * dt;
      state.fuel = Math.max(0, state.fuel - SHIP.fuelBurn * dt);
      // Exhaust: two particles a step from the tail.
      const back = ship.angle + Math.PI;
      const bx = ship.x + Math.cos(back) * 16;
      const by = ship.y + Math.sin(back) * 16;
      spawnParticle(bx, by, Math.cos(back) * 90 + (random() - 0.5) * 40, Math.sin(back) * 90 + (random() - 0.5) * 40, 0.35, 2.5, random() < 0.5 ? '#fb923c' : '#facc15');
    } else {
      state.fuel = Math.min(FUEL_MAX, state.fuel + SHIP.solarTrickle * dt);
    }
    const damp = 1 - SHIP.damping * dt;
    ship.vx *= damp;
    ship.vy *= damp;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.4; }
    if (ship.x > FIELD.width - SHIP.radius) { ship.x = FIELD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.4; }
    if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.4; }
    if (ship.y > FIELD.height - SHIP.radius) { ship.y = FIELD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.4; }
    // Planets and the station are solid: rest on the surface instead of flying through.
    for (const p of planets) {
      const d = dist(ship.x, ship.y, p.x, p.y);
      const min = p.r + SHIP.radius;
      if (d > 0 && d < min) {
        const nx = (ship.x - p.x) / d;
        const ny = (ship.y - p.y) / d;
        ship.x = p.x + nx * min;
        ship.y = p.y + ny * min;
        const radial = ship.vx * nx + ship.vy * ny;
        if (radial < 0) {
          ship.vx -= radial * nx;
          ship.vy -= radial * ny;
        }
      }
    }
    {
      const d = dist(ship.x, ship.y, station.x, station.y);
      const min = station.r + SHIP.radius - 4;
      if (d > 0 && d < min) {
        const nx = (ship.x - station.x) / d;
        const ny = (ship.y - station.y) / d;
        ship.x = station.x + nx * min;
        ship.y = station.y + ny * min;
        const radial = ship.vx * nx + ship.vy * ny;
        if (radial < 0) {
          ship.vx -= radial * nx;
          ship.vy -= radial * ny;
        }
      }
    }
    if (speed > 25) {
      const target = Math.atan2(ship.vy, ship.vx);
      let diff = target - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ship.angle += diff * Math.min(1, 12 * dt);
    }
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // --- oxygen: drains always, refills near a habitable planet or the station ---
    let nearAir = false;
    for (const p of planets) {
      if (p.habitable && dist(ship.x, ship.y, p.x, p.y) < p.r + HARVEST_RADIUS + 40) { nearAir = true; break; }
    }
    if (!nearAir && dist(ship.x, ship.y, station.x, station.y) < station.r + 90) nearAir = true;
    if (!harmless) {
      state.oxygen -= OXYGEN_DRAIN * dt;
      if (nearAir) state.oxygen = Math.min(OXYGEN_MAX, state.oxygen + OXYGEN_REFILL * dt);
      if (state.oxygen <= 0) {
        state.oxygen = 0;
        state.suffocateTimer += dt;
        if (state.suffocateTimer >= SUFFOCATE_EVERY) {
          state.suffocateTimer = 0;
          state.hull -= 1;
          state.flash = 0.5;
          events |= EVENT_HIT;
          if (state.hull <= 0) {
            events |= EVENT_OVER;
            return events;
          }
        }
      } else {
        state.suffocateTimer = 0;
      }
    }

    // --- station: hold E to refuel ---
    const nearStation = dist(ship.x, ship.y, station.x, station.y) < station.r + 60;
    if (!harmless && nearStation && ctrl.interact) {
      state.fuel = Math.min(FUEL_MAX, state.fuel + FUEL_REFILL * dt);
      if (random() < 0.3) {
        spawnParticle(ship.x + (random() - 0.5) * 20, ship.y + (random() - 0.5) * 20, 0, -20, 0.4, 2, '#4ade80');
      }
    }

    // --- planets: harvest with E, crystals regrow slowly ---
    state.harvesting = null;
    for (const p of planets) {
      if (p.crystalsLeft < p.crystalsMax) {
        p.regenTimer += dt;
        if (p.regenTimer >= 15) {
          p.regenTimer = 0;
          p.crystalsLeft += 1;
        }
      }
      const d = dist(ship.x, ship.y, p.x, p.y);
      if (harmless || !ctrl.interact || d > p.r + HARVEST_RADIUS || p.crystalsLeft <= 0) continue;
      state.harvesting = p;
      state.harvestT += dt;
      if (random() < 0.5) {
        const a = random() * Math.PI * 2;
        spawnParticle(p.x + Math.cos(a) * p.r * 0.7, p.y + Math.sin(a) * p.r * 0.7, Math.cos(a) * 30, Math.sin(a) * 30 - 20, 0.5, 2, '#67e8f9');
      }
      if (state.harvestT >= HARVEST_TIME) {
        state.harvestT = 0;
        p.crystalsLeft -= 1;
        state.crystals += 1;
        state.score += HARVEST_POINTS;
        burst(ship.x, ship.y, '#67e8f9', 16, 140);
        events |= EVENT_HARVEST;
        const m = mission();
        if (p.name === m.planet) {
          m.got += 1;
          if (m.got >= m.need) {
            state.score += MISSION_BONUS * state.sector;
            state.sector += 1;
            state.missionIndex += 1;
            burst(ship.x, ship.y, '#f2c94c', 26, 200);
            events |= EVENT_MISSION;
            // Stock the next mission's planet for its full quota.
            const next = targetPlanet();
            next.crystalsLeft = Math.max(next.crystalsLeft, mission().need);
          }
        }
      }
    }
    if (!state.harvesting) state.harvestT = 0;

    // --- floating crystals ---
    for (const f of floaters) {
      if (!f.active) {
        f.respawn -= dt;
        if (f.respawn <= 0) spawnFloater(f);
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += dt * 1.5;
      if (f.x < 20 || f.x > FIELD.width - 20) f.vx *= -1;
      if (f.y < 20 || f.y > FIELD.height - 20) f.vy *= -1;
      if (harmless) continue;
      if (dist(ship.x, ship.y, f.x, f.y) < SHIP.radius + 16) {
        f.active = false;
        f.respawn = 4;
        state.crystals += 1;
        state.score += FLOATER_POINTS;
        burst(f.x, f.y, '#67e8f9', 12, 120);
        events |= EVENT_PICKUP;
      }
    }

    // --- asteroids: keep the count at the sector's level, drift and wrap ---
    let active = 0;
    for (const a of asteroids) if (a.active) active += 1;
    state.asteroidTimer -= dt;
    if (active < asteroidTarget() && state.asteroidTimer <= 0) {
      for (const a of asteroids) {
        if (!a.active && a.respawn <= 0) { spawnAsteroid(a); break; }
      }
      state.asteroidTimer = 0.8;
    }
    for (const a of asteroids) {
      if (!a.active) {
        if (a.respawn > 0) a.respawn -= dt;
        continue;
      }
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.vr * dt;
      const m = 60;
      if (a.x < -m) a.x = FIELD.width + m;
      if (a.x > FIELD.width + m) a.x = -m;
      if (a.y < -m) a.y = FIELD.height + m;
      if (a.y > FIELD.height + m) a.y = -m;
      if (harmless || ship.invulnerable > 0) continue;
      if (dist(ship.x, ship.y, a.x, a.y) < SHIP.radius + a.r * 0.85) {
        a.active = false;
        a.respawn = 2.5;
        state.hull -= 1;
        state.flash = 0.6;
        ship.invulnerable = SHIP.invulnerable;
        const d = dist(ship.x, ship.y, a.x, a.y) || 1;
        ship.vx += ((ship.x - a.x) / d) * 220;
        ship.vy += ((ship.y - a.y) / d) * 220;
        explosion(ship.x, ship.y);
        events |= EVENT_HIT;
        if (state.hull <= 0) {
          events |= EVENT_OVER;
          return events;
        }
      }
    }

    // --- particles ---
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 1.5 * dt;
      p.vy *= 1 - 1.5 * dt;
    }

    return events;
  }

  reset();
  return { state, reset, step, mission, targetPlanet };
}
