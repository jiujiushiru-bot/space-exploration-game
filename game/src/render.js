// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop colour.
// Parallax stars and nebulae come from a fixed seed so the backdrop is identical every run;
// planets, ship, asteroids and particles are drawn from the world state.
import { FIELD, FONT, FUEL_MAX, HULL_MAX, OXYGEN_MAX, PALETTE, SHIP } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 78 };

// Fixed-seed backdrop: identical on every load, so screenshots are repeatable.
const bgRandom = createRandom(20261204);
const NEBULAE = Array.from({ length: 5 }, () => ({
  x: bgRandom() * FIELD.width,
  y: bgRandom() * FIELD.height,
  r: 180 + bgRandom() * 260,
  color: ['#7c3aed', '#0e7490', '#be185d', '#1d4ed8', '#065f46'][Math.floor(bgRandom() * 5)],
}));
const STARS = [];
for (let layer = 0; layer < 3; layer += 1) {
  const count = [90, 60, 36][layer];
  const stars = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: bgRandom() * FIELD.width,
      y: bgRandom() * FIELD.height,
      r: 0.6 + bgRandom() * (layer + 1) * 0.7,
      tw: bgRandom() * Math.PI * 2,
      warm: bgRandom() < 0.25,
    });
  }
  STARS.push(stars);
}
const PARALLAX = [0.015, 0.04, 0.08];

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('SCORE ');
  const crystalLabel = cachedLabel('◆ ');
  const sectorLabel = cachedLabel('SECTOR ');
  const finalLabel = cachedLabel('Score ');
  const bestLabel = cachedLabel('Best ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawBackground(state) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    context.save();
    context.globalCompositeOperation = 'screen';
    for (const n of NEBULAE) {
      const g = context.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      g.addColorStop(0, n.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.16;
      context.fillStyle = g;
      context.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }
    context.restore();
    context.globalAlpha = 1;

    // Three parallax star layers drift against the ship's position.
    for (let layer = 0; layer < 3; layer += 1) {
      const ox = -state.ship.x * PARALLAX[layer];
      const oy = -state.ship.y * PARALLAX[layer];
      for (const s of STARS[layer]) {
        let x = (s.x + ox) % FIELD.width;
        let y = (s.y + oy) % FIELD.height;
        if (x < 0) x += FIELD.width;
        if (y < 0) y += FIELD.height;
        const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * 1.7 + s.tw);
        context.globalAlpha = twinkle;
        context.fillStyle = s.warm ? '#fde68a' : '#e2e8f0';
        context.beginPath();
        context.arc(x, y, s.r, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(p, t) {
    const pulse = 1 + 0.02 * Math.sin(t * 2 + p.x);
    // Atmosphere glow.
    const glow = context.createRadialGradient(p.x, p.y, p.r * 0.8, p.x, p.y, p.r * 1.45 * pulse);
    glow.addColorStop(0, p.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.22;
    context.fillStyle = glow;
    context.beginPath();
    context.arc(p.x, p.y, p.r * 1.45 * pulse, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;

    // Body: lit from the top-left.
    const body = context.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.1, p.x, p.y, p.r);
    body.addColorStop(0, p.base);
    body.addColorStop(0.7, p.base);
    body.addColorStop(1, p.dark);
    context.fillStyle = body;
    context.beginPath();
    context.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    context.fill();

    // Craters / surface marks.
    context.fillStyle = 'rgba(0,0,0,0.18)';
    for (const c of p.craters) {
      context.beginPath();
      context.arc(p.x + c.dx, p.y + c.dy, c.r, 0, Math.PI * 2);
      context.fill();
    }
    if (p.kind === 'lava') {
      context.strokeStyle = 'rgba(251,191,36,0.7)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y - p.r * 0.2, p.r * 0.45, 0.4, 2.2);
      context.stroke();
      context.beginPath();
      context.arc(p.x + p.r * 0.2, p.y + p.r * 0.35, p.r * 0.3, 2.6, 4.4);
      context.stroke();
    }
    if (p.ring) {
      context.save();
      context.translate(p.x, p.y);
      context.rotate(-0.35);
      context.strokeStyle = 'rgba(251,191,36,0.55)';
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(0, 0, p.r * 1.7, p.r * 0.42, 0, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(254,243,199,0.35)';
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(0, 0, p.r * 1.45, p.r * 0.34, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }

    // Name and crystals left.
    text(p.name, p.x, p.y + p.r + 22, 15, PALETTE.text, 'center');
    text('◆'.repeat(Math.max(0, p.crystalsLeft)), p.x, p.y + p.r + 40, 13, PALETTE.cyan, 'center');
  }

  function drawStation(s, t) {
    const blink = Math.sin(t * 4) > 0;
    context.save();
    context.translate(s.x, s.y);
    context.rotate(t * 0.25);
    context.strokeStyle = '#94a3b8';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(0, 0, s.r, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#64748b';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, 0, s.r * 0.55, 0, Math.PI * 2);
    context.stroke();
    context.restore();
    context.fillStyle = '#e2e8f0';
    context.beginPath();
    context.arc(s.x, s.y, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = blink ? '#4ade80' : '#166534';
    context.beginPath();
    context.arc(s.x, s.y - s.r - 6, 3, 0, Math.PI * 2);
    context.fill();
    text(s.name, s.x, s.y + s.r + 22, 13, PALETTE.muted, 'center');
    text('dock + hold E to refuel', s.x, s.y + s.r + 38, 12, PALETTE.muted, 'center');
  }

  function drawAsteroid(a) {
    context.save();
    context.translate(a.x, a.y);
    context.rotate(a.rot);
    context.beginPath();
    for (let i = 0; i < a.verts.length; i += 1) {
      const ang = (i / a.verts.length) * Math.PI * 2;
      const r = a.r * a.verts[i];
      if (i === 0) context.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      else context.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    context.closePath();
    context.fillStyle = '#78716c';
    context.fill();
    context.strokeStyle = '#44403c';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.arc(-a.r * 0.25, -a.r * 0.2, a.r * 0.22, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawFloater(f) {
    context.save();
    context.translate(f.x, f.y);
    context.rotate(f.rot);
    const s = 10 + Math.sin(f.rot * 2) * 1.5;
    context.shadowColor = '#67e8f9';
    context.shadowBlur = 12;
    context.fillStyle = '#67e8f9';
    context.beginPath();
    context.moveTo(0, -s);
    context.lineTo(s * 0.7, 0);
    context.lineTo(0, s);
    context.lineTo(-s * 0.7, 0);
    context.closePath();
    context.fill();
    context.shadowBlur = 0;
    context.fillStyle = '#ecfeff';
    context.beginPath();
    context.moveTo(0, -s * 0.45);
    context.lineTo(s * 0.32, 0);
    context.lineTo(0, s * 0.45);
    context.lineTo(-s * 0.32, 0);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawShip(state) {
    const ship = state.ship;
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0) return; // blink after a hit
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    // Engine flame.
    if (ship.thrusting) {
      const flick = 14 + Math.sin(state.elapsed * 40) * 5;
      const flame = context.createLinearGradient(-14, 0, -14 - flick, 0);
      flame.addColorStop(0, '#fde047');
      flame.addColorStop(0.5, '#fb923c');
      flame.addColorStop(1, 'rgba(239,68,68,0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-12, -6);
      context.lineTo(-14 - flick, 0);
      context.lineTo(-12, 6);
      context.closePath();
      context.fill();
    }
    // Hull: sleek arrow with swept wings.
    const hull = context.createLinearGradient(-14, 0, 18, 0);
    hull.addColorStop(0, '#7dd3fc');
    hull.addColorStop(0.6, '#e0f2fe');
    hull.addColorStop(1, '#ffffff');
    context.fillStyle = hull;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-10, -11);
    context.lineTo(-14, -5);
    context.lineTo(-6, 0);
    context.lineTo(-14, 5);
    context.lineTo(-10, 11);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(12,74,110,0.9)';
    context.lineWidth = 1.5;
    context.stroke();
    // Cockpit.
    context.fillStyle = '#0ea5e9';
    context.beginPath();
    context.arc(7, 0, 4.5, 0, Math.PI * 2);
    context.fill();
    context.restore();

    // Harvest progress ring.
    if (state.harvesting) {
      const frac = state.harvestT / 0.9;
      context.strokeStyle = 'rgba(103,232,249,0.9)';
      context.lineWidth = 4;
      context.beginPath();
      context.arc(ship.x, ship.y, SHIP.radius + 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      context.stroke();
    }
  }

  function drawParticles(state) {
    context.save();
    context.globalCompositeOperation = 'lighter';
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    context.globalAlpha = 1;
  }

  function drawField(state) {
    drawBackground(state);
    for (const p of state.planets) drawPlanet(p, state.elapsed);
    drawStation(state.station, state.elapsed);
    for (const f of state.floaters) if (f.active) drawFloater(f);
    for (const a of state.asteroids) if (a.active) drawAsteroid(a);
    drawParticles(state);
    drawShip(state);
  }

  function bar(x, y, w, h, frac, color, label) {
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.fillRect(x - 1, y - 1, w + 2, h + 2);
    context.fillStyle = '#1e293b';
    context.fillRect(x, y, w, h);
    context.fillStyle = frac < 0.25 ? PALETTE.danger : color;
    context.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h);
    text(label, x - 8, y + 1, 11, PALETTE.muted, 'right');
  }

  function drawHud(state, mission) {
    context.textBaseline = 'top';
    text(scoreLabel(state.score), 24, 18, 26, PALETTE.text, 'left');
    text(crystalLabel(state.crystals), 24, 50, 20, PALETTE.cyan, 'left');
    text(sectorLabel(state.sector), FIELD.width / 2, 18, 22, PALETTE.text, 'center');
    const m = mission;
    text(`MISSION: Harvest ${m.need} crystals from ${m.planet}  (${m.got}/${m.need})`, FIELD.width / 2, 48, 16, PALETTE.gold, 'center');
    // Hull hearts.
    for (let i = 0; i < HULL_MAX; i += 1) {
      const x = FIELD.width - 24 - (HULL_MAX - i) * 30;
      const y = 30;
      context.fillStyle = i < state.hull ? '#f87171' : 'rgba(255,255,255,0.15)';
      context.beginPath();
      context.moveTo(x, y + 6);
      context.bezierCurveTo(x - 9, y - 3, x - 4, y - 11, x, y - 4);
      context.bezierCurveTo(x + 4, y - 11, x + 9, y - 3, x, y + 6);
      context.fill();
    }
    bar(FIELD.width - 224, 52, 200, 12, state.fuel / FUEL_MAX, PALETTE.fuel, 'FUEL');
    bar(FIELD.width - 224, 82, 200, 12, state.oxygen / OXYGEN_MAX, PALETTE.oxygen, 'OXYGEN');
    // Warnings.
    if (state.fuel < 25) {
      const blink = Math.sin(state.elapsed * 6) > 0;
      if (blink) text('LOW FUEL — dock at HELIOS STATION (hold E)', FIELD.width / 2, FIELD.height - 34, 17, PALETTE.danger, 'center');
    } else if (state.oxygen < 25) {
      const blink = Math.sin(state.elapsed * 6) > 0;
      if (blink) text('LOW OXYGEN — fly near Aurelia or the station', FIELD.width / 2, FIELD.height - 34, 17, PALETTE.danger, 'center');
    } else {
      text('WASD / arrows: thrust · E: harvest / refuel · P: pause', FIELD.width / 2, FIELD.height - 34, 14, PALETTE.muted, 'center');
    }
    // Red flash after a hit.
    if (state.flash > 0) {
      context.fillStyle = `rgba(239,68,68,${(state.flash * 0.28).toFixed(3)})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 82, 46, accent || PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'Pilot your ship across a living star chart.',
    'Harvest crystals from five planets, finish missions,',
    'and watch your fuel and oxygen — the void is patient.',
    'Dodge the asteroids. Dock at HELIOS to refuel.',
    'WASD / arrows: thrust · E: harvest / refuel · P: pause',
    '',
  ];
  const PAUSED_LINES = ['The stars will wait for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, mission) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawField(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[5] = bestLabel(best);
      drawPanel('STELLAR DRIFT', TITLE_LINES, 'Press Space or click to launch', PALETTE.cyan);
      return;
    }
    drawHud(state, mission);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = finalLabel(state.score);
      OVER_LINES[1] = `Crystals ${state.crystals} · Sector ${state.sector}`;
      OVER_LINES[2] = bestLabel(best);
      drawPanel('MISSION FAILED', OVER_LINES, 'Press R or Space to fly again', PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
