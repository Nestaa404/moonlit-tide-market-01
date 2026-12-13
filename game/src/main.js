import {
  makeRng, ZONES, BAITS, RARITIES, RARITY_COLORS, SPECIES, UPGRADES, MAX_LEVEL,
  pickFish, biteDelay, HOOK_WINDOW, createFight, stepFight, dailyTarget, upgradeCost,
} from './engine.js';

const W = 1280, H = 720, HUD = 56, SURFACE = 192, PANEL = 612;
const BANDS = [[192, 332], [332, 472], [472, 612]]; // shallow / kelp / abyss
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let seed = parseInt(params.get('seed') || '7', 10) || 7;

let view = { s: 1, ox: 0, oy: 0 };
function resize() {
  canvas.width = innerWidth; canvas.height = innerHeight;
  view.s = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.s) / 2;
  view.oy = (innerHeight - H * view.s) / 2;
}
addEventListener('resize', resize); resize();

let G, buttons = [], mouse = { x: 0, y: 0, down: false }, keys = {};
let muted = false, audio = null, editingSeed = false, seedDraft = '';

function beep(freq, dur = 0.12, type = 'sine', vol = 0.12) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* audio is optional */ }
}

function newGame(s) {
  seed = s;
  const rng = makeRng(s * 7919 + 13);
  const vrng = makeRng(s * 104729 + 5);
  G = {
    rng, phase: 'choose', overlay: null, paused: false, staging: !!shot,
    zone: 0, bait: 0, coins: 20, score: 0, day: 1, timeLeft: 300,
    basket: [], log: [], dex: new Set(), levels: { rod: 1, line: 1, lure: 1 },
    target: dailyTarget(rng, 1), caughtToday: 0, earnedToday: 0, bestToday: null,
    totalCaught: 0, power: 0, powerDir: 1, castT: 0, bobber: { x: 700, y: 262 },
    biteIn: 0, hookIn: 0, pendingFish: null, fight: null, lastCatch: null,
    message: '', messageT: 0, t: 0,
    bgFish: Array.from({ length: 15 }, (_, i) => {
      const zone = i % 3;
      const pool = SPECIES.filter(sp => sp.zone === zone);
      return { sp: pool[Math.floor(vrng() * pool.length)], zone, x: vrng() * W,
        y: BANDS[zone][0] + 45 + vrng() * 85, len: 46 + vrng() * 60,
        dir: vrng() < 0.5 ? 1 : -1, speed: 14 + vrng() * 26, ph: vrng() * 6.28 };
    }),
    plankton: Array.from({ length: 90 }, () => ({ x: vrng() * W, y: SURFACE + vrng() * 410, r: 1 + vrng() * 2.2, ph: vrng() * 6.28 })),
    stars: Array.from({ length: 70 }, () => ({ x: vrng() * W, y: HUD + vrng() * 120, r: 0.8 + vrng() * 1.6 })),
    kelp: Array.from({ length: 26 }, () => ({ x: 30 + vrng() * 1220, h: 70 + vrng() * 110, ph: vrng() * 6.28 })),
  };
}
newGame(seed);

// ---------- staging states for screenshots ----------
function stage(name) {
  G.staging = true;
  const addCatch = (spName, kg, value) => {
    const sp = SPECIES.find(s => s.name === spName);
    const f = { species: sp, name: sp.name, rarity: sp.rarity, kg, value, score: value };
    G.basket.push(f); G.log.push(f); G.dex.add(sp.name); return f;
  };
  if (name === 'cover') {
    G.zone = 2; G.bait = 2; G.coins = 1240; G.score = 8450; G.timeLeft = 222; G.day = 3;
    G.levels = { rod: 3, line: 3, lure: 2 };
    ['Moon Minnow', 'Lantern Perch', 'Jade Seahorse', 'Nebula Angler', 'Tideglass Koi']
      .forEach((n, i) => addCatch(n, 1.2 + i, 40 + i * 60));
    const sp = SPECIES.find(s => s.name === 'Moon-Eater Leviathan');
    const fish = { species: sp, name: sp.name, rarity: 3, kg: 28.4, value: 2796, score: 3496 };
    G.fight = createFight(makeRng(42), fish, G.levels);
    G.fight.tension = 63; G.fight.distance = 36; G.fight.surge = 0.5;
    G.phase = 'fight'; G.t = 12.4;
  } else if (name === 'spots') {
    G.zone = 1; G.bait = 1; G.coins = 460; G.score = 2130; G.timeLeft = 264; G.day = 2;
    ['Coral Sardine', 'Mossback Bass'].forEach((n, i) => addCatch(n, 1 + i, 34 + i * 22));
    G.phase = 'choose'; G.t = 8.2;
    G.message = 'Pick a depth + bait, then hold CAST!';
  } else if (name === 'dex') {
    G.coins = 890; G.score = 5120; G.timeLeft = 198; G.day = 3;
    G.levels = { rod: 3, line: 2, lure: 3 };
    SPECIES.slice(0, 14).forEach((sp, i) => { if (i % 4 !== 3) G.dex.add(sp.name); });
    ['Pearl Snapper', 'Velvet Grouper'].forEach((n, i) => addCatch(n, 2.4 + i, 118 + i * 90));
    G.overlay = 'dex'; G.t = 5.5;
  } else if (name === 'result') {
    G.coins = 1730; G.score = 9640; G.timeLeft = 0; G.day = 3; G.caughtToday = 7; G.earnedToday = 1134;
    G.target = { kind: 'coins', n: 410, label: 'Earn 410 coins' };
    [['Moon Minnow', 0.9, 29], ['Lantern Perch', 2.2, 108], ['Jade Seahorse', 1.1, 75],
     ['Tideglass Koi', 4.6, 297], ['Velvet Grouper', 5.1, 195], ['Nebula Angler', 6.8, 396],
     ['Coral Sardine', 1.3, 34]].forEach(([n, kg, v]) => addCatch(n, kg, v));
    G.bestToday = G.log[5];
    G.overlay = 'dayend'; G.t = 3.1;
  }
}
if (shot) stage(shot);

// ---------- helpers ----------
const basketValue = () => G.basket.reduce((a, f) => a + f.value, 0);
function say(msg) { G.message = msg; G.messageT = 3.2; statusEl.textContent = msg; }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function text(str, x, y, size, color = '#fff', align = 'left', weight = 900) {
  ctx.font = `${weight} ${size}px Arial, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = 'rgba(4,10,24,0.85)';
  ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function button(id, x, y, w, h, label, opts = {}) {
  const hot = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.save();
  rr(x, y, w, h, 12);
  ctx.fillStyle = opts.fill || (opts.active ? '#ffb703' : hot ? '#1d5f7a' : '#123a52');
  ctx.fill();
  ctx.lineWidth = opts.active ? 4 : 2.5;
  ctx.strokeStyle = opts.active ? '#fff3b0' : '#7fd8f7'; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 24, opts.active ? '#3a2400' : (opts.color || '#eaf7ff'), 'center');
  ctx.restore();
  buttons.push({ id, x, y, w, h });
  return hot;
}

// ---------- fish drawing ----------
function drawFish(x, y, len, sp, dir, t, alpha = 1, silhouette = false) {
  const hgt = len / sp.ratio;
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = alpha;
  const wag = Math.sin(t * 7 + x * 0.01) * len * 0.06;
  if (!silhouette && sp.rarity >= 2) {
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, len * 0.75);
    glow.addColorStop(0, RARITY_COLORS[sp.rarity] + '55'); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, len * 0.75, 0, 6.29); ctx.fill();
  }
  // tail
  ctx.fillStyle = silhouette ? '#0a1c30' : sp.c2;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0); ctx.lineTo(-len * 0.66, -hgt * 0.52 + wag);
  ctx.lineTo(-len * 0.58, wag * 0.4); ctx.lineTo(-len * 0.66, hgt * 0.52 + wag);
  ctx.closePath(); ctx.fill();
  // dorsal fin
  ctx.beginPath();
  ctx.moveTo(-len * 0.18, -hgt * 0.38); ctx.quadraticCurveTo(len * 0.05, -hgt * 0.78, len * 0.24, -hgt * 0.34);
  ctx.quadraticCurveTo(0, -hgt * 0.22, -len * 0.18, -hgt * 0.38); ctx.fill();
  // body
  const grad = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  if (silhouette) { grad.addColorStop(0, '#10283f'); grad.addColorStop(1, '#081726'); }
  else { grad.addColorStop(0, sp.c1); grad.addColorStop(0.55, sp.c2); grad.addColorStop(1, sp.c1); }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-len * 0.48, 0);
  ctx.quadraticCurveTo(-len * 0.1, -hgt * 0.62, len * 0.3, -hgt * 0.34);
  ctx.quadraticCurveTo(len * 0.52, -hgt * 0.1, len * 0.52, 0);
  ctx.quadraticCurveTo(len * 0.52, hgt * 0.14, len * 0.28, hgt * 0.38);
  ctx.quadraticCurveTo(-len * 0.12, hgt * 0.6, -len * 0.48, 0);
  ctx.fill();
  ctx.lineWidth = Math.max(2, len / 90); ctx.strokeStyle = 'rgba(3,12,24,0.7)'; ctx.stroke();
  if (!silhouette) {
    ctx.save(); ctx.clip();
    if (sp.pattern === 'stripes') {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 5; i++) {
        const sx = -len * 0.3 + i * len * 0.16;
        ctx.beginPath(); ctx.ellipse(sx, 0, len * 0.035, hgt * 0.55, 0.25, 0, 6.29); ctx.fill();
      }
    } else if (sp.pattern === 'spots' || sp.pattern === 'glow') {
      for (let i = 0; i < 14; i++) {
        const px = -len * 0.38 + ((i * 37) % 80) / 100 * len;
        const py = Math.sin(i * 2.7) * hgt * 0.3;
        ctx.fillStyle = sp.pattern === 'glow' ? 'rgba(255,255,190,0.95)' : 'rgba(255,255,255,0.5)';
        ctx.beginPath(); ctx.arc(px, py, Math.max(2, len * 0.022), 0, 6.29); ctx.fill();
      }
    }
    // scale arcs
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(-len * 0.28 + i * len * 0.13, -hgt * 0.22 + r * hgt * 0.22, len * 0.055, 0.4, 2.4);
      ctx.stroke();
    }
    ctx.restore();
    // pectoral fin + gill + eye + mouth
    ctx.fillStyle = sp.c2;
    ctx.beginPath(); ctx.ellipse(len * 0.08, hgt * 0.2, len * 0.11, hgt * 0.16, 0.7, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(3,12,24,0.55)'; ctx.lineWidth = Math.max(2, len / 110);
    ctx.beginPath(); ctx.arc(len * 0.3, 0, hgt * 0.34, -1.1, 1.1); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(len * 0.38, -hgt * 0.12, Math.max(3, len * 0.045), 0, 6.29); ctx.fill();
    ctx.fillStyle = '#0a1420'; ctx.beginPath(); ctx.arc(len * 0.395, -hgt * 0.12, Math.max(2, len * 0.026), 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(3,12,24,0.8)';
    ctx.beginPath(); ctx.arc(len * 0.47, hgt * 0.08, len * 0.045, 0.3, 2.2); ctx.stroke();
  }
  ctx.restore();
}

// ---------- scene ----------
function drawScene() {
  // sky
  let g = ctx.createLinearGradient(0, HUD, 0, SURFACE);
  g.addColorStop(0, '#0b1030'); g.addColorStop(1, '#274b73');
  ctx.fillStyle = g; ctx.fillRect(0, HUD, W, SURFACE - HUD);
  ctx.fillStyle = '#fff';
  for (const s of G.stars) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(G.t * 2 + s.x); ctx.fillRect(s.x, s.y, s.r, s.r); }
  ctx.globalAlpha = 1;
  // moon + halo
  const halo = ctx.createRadialGradient(742, 118, 10, 742, 118, 130);
  halo.addColorStop(0, 'rgba(255,244,190,0.5)'); halo.addColorStop(1, 'transparent');
  ctx.fillStyle = halo; ctx.fillRect(600, 0, 300, SURFACE);
  ctx.fillStyle = '#fff6cf'; ctx.beginPath(); ctx.arc(742, 118, 47, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#eadfae';
  [[725, 100, 9], [758, 132, 7], [748, 96, 5]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); });
  text('MOONLIT TIDE MARKET', 26, 90, 37, '#ffe9a3');
  text('Night fishing at the floating lantern pier', 28, 126, 21, '#bfe9ff', 'left', 700);

  // water zones
  const zoneCols = [['#14607e', '#0d4a68'], ['#0b3d5c', '#082f4a'], ['#061e38', '#030f22']];
  BANDS.forEach(([y0, y1], i) => {
    g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, zoneCols[i][0]); g.addColorStop(1, zoneCols[i][1]);
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0);
    if (G.zone === i && (G.phase === 'choose' || G.phase === 'fight')) {
      ctx.fillStyle = 'rgba(255,214,90,0.10)'; ctx.fillRect(0, y0, W, y1 - y0);
      ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 3; ctx.strokeRect(2, y0 + 2, W - 4, y1 - y0 - 4);
    }
  });
  // moon reflection
  ctx.fillStyle = 'rgba(255,246,207,0.13)';
  for (let i = 0; i < 16; i++) {
    const y = SURFACE + 8 + i * 25, w = 18 + i * 4 + Math.sin(G.t * 2 + i * 1.7) * 16;
    ctx.fillRect(742 - w / 2 + Math.sin(i * 2.3) * 14, y, w, 4);
  }
  // surface waves
  ctx.strokeStyle = 'rgba(190,240,255,0.8)'; ctx.lineWidth = 3; ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = SURFACE + Math.sin(x * 0.03 + G.t * 2.4) * 3;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  // coral (shallow), kelp (mid), rocks (abyss)
  const vr = makeRng(seed * 31 + 7);
  for (let i = 0; i < 12; i++) {
    const x = 60 + vr() * 1160, s = 8 + vr() * 13;
    ctx.fillStyle = ['#ff7e67', '#ffab91', '#f06292'][i % 3];
    for (let b = 0; b < 4; b++) { ctx.beginPath(); ctx.arc(x + (b - 1.5) * s * 0.55, 332 - s * 0.35 - (b % 2) * s * 0.4, s * 0.42, 0, 6.29); ctx.fill(); }
  }
  ctx.strokeStyle = 'rgba(46,160,90,0.85)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const k of G.kelp) {
    ctx.beginPath(); ctx.moveTo(k.x, 472);
    ctx.quadraticCurveTo(k.x + Math.sin(G.t * 1.3 + k.ph) * 18, 472 - k.h * 0.6,
      k.x + Math.sin(G.t * 1.3 + k.ph + 1) * 26, 472 - k.h);
    ctx.stroke();
    ctx.fillStyle = 'rgba(72,199,116,0.8)';
    for (let lf = 1; lf <= 3; lf++) {
      const u = lf / 4, lx = k.x + Math.sin(G.t * 1.3 + k.ph + u) * 22 * u, ly = 472 - k.h * u;
      ctx.beginPath(); ctx.ellipse(lx + (lf % 2 ? 11 : -11), ly, 13, 5, lf % 2 ? 0.6 : -0.6, 0, 6.29); ctx.fill();
    }
  }
  ctx.fillStyle = '#12283f';
  for (let i = 0; i < 9; i++) {
    const x = i * 155 + 20, h = 26 + ((i * 53) % 40);
    ctx.beginPath(); ctx.moveTo(x, 612); ctx.lineTo(x + 55, 612 - h); ctx.lineTo(x + 120, 612); ctx.closePath(); ctx.fill();
  }
  // plankton + bubbles
  for (const p of G.plankton) {
    ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(G.t * 1.8 + p.ph));
    ctx.fillStyle = '#a8fff0'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(200,240,255,0.6)'; ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const x = (i * 173 + 60) % W, y = 612 - ((G.t * (18 + i % 5 * 6) + i * 97) % 400);
    ctx.beginPath(); ctx.arc(x + Math.sin(G.t * 3 + i) * 5, y, 3 + (i % 3) * 2, 0, 6.29); ctx.stroke();
  }
  // background fish
  for (const f of G.bgFish) {
    const span = W + 220;
    let x = (f.x + G.t * f.speed * f.dir) % span; if (x < 0) x += span; x -= 110;
    drawFish(x, f.y + Math.sin(G.t * 1.6 + f.ph) * 7, f.len, f.sp, f.dir, G.t, 0.62);
  }
  drawPier();
  // zone labels (big, thumbnail-readable)
  BANDS.forEach(([y0], i) => {
    const label = `${i + 1} · ${ZONES[i].name} · ${ZONES[i].depth}`;
    ctx.font = '900 27px Arial';
    const w = ctx.measureText(label).width + 30;
    rr(14, y0 + 10, w, 42, 10);
    ctx.fillStyle = G.zone === i ? 'rgba(255,183,3,0.92)' : 'rgba(4,20,38,0.72)'; ctx.fill();
    text(label, 14 + w / 2, y0 + 32, 27, G.zone === i ? '#3a2400' : '#cfeeff', 'center');
    buttons.push({ id: 'zone' + i, x: 14, y: y0 + 10, w, h: 42 });
  });
}

function drawPier() {
  // posts + deck
  ctx.fillStyle = '#4a3220';
  [70, 210, 350, 1030, 1170].forEach(x => ctx.fillRect(x, SURFACE, 16, 150));
  ctx.fillStyle = '#6d4a2c'; ctx.fillRect(0, SURFACE - 14, 470, 16);
  ctx.fillRect(990, SURFACE - 14, 290, 16);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
  for (let x = 8; x < 470; x += 42) { ctx.beginPath(); ctx.moveTo(x, SURFACE - 14); ctx.lineTo(x, SURFACE + 2); ctx.stroke(); }
  // lantern string
  ctx.strokeStyle = 'rgba(255,220,150,0.7)'; ctx.lineWidth = 2; ctx.beginPath();
  ctx.moveTo(10, 132); ctx.quadraticCurveTo(500, 196, 990, 128); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const u = i / 10, x = 10 + u * 980, y = 132 + Math.sin(u * Math.PI) * 34 - u * 4;
    const glow = ctx.createRadialGradient(x, y + 10, 2, x, y + 10, 30);
    glow.addColorStop(0, 'rgba(255,190,80,0.75)'); glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow; ctx.fillRect(x - 30, y - 20, 60, 60);
    ctx.fillStyle = i % 2 ? '#ff9f43' : '#ffd65a';
    ctx.beginPath(); ctx.ellipse(x, y + 10, 9, 12, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = 2; ctx.stroke();
  }
  // fisher silhouette + rod
  const fx = 428, fy = SURFACE - 14;
  ctx.fillStyle = '#101c2e';
  ctx.beginPath(); ctx.arc(fx, fy - 62, 13, 0, 6.29); ctx.fill();            // head
  ctx.fillRect(fx - 20, fy - 76, 40, 7);                                     // hat brim
  ctx.beginPath(); ctx.moveTo(fx - 12, fy); ctx.lineTo(fx - 7, fy - 50);
  ctx.lineTo(fx + 10, fy - 50); ctx.lineTo(fx + 13, fy); ctx.closePath(); ctx.fill(); // coat
  ctx.strokeStyle = '#101c2e'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx + 6, fy - 42); ctx.lineTo(fx + 40, fy - 32); ctx.stroke(); // arm
  const bend = G.phase === 'fight' && G.fight ? G.fight.tension * 0.35 : 6;
  const tip = { x: fx + 152, y: fy - 108 + bend };
  ctx.strokeStyle = '#2c1c10'; ctx.lineWidth = 5; ctx.beginPath();
  ctx.moveTo(fx + 26, fy - 28);
  ctx.quadraticCurveTo(fx + 96, fy - 96, tip.x, tip.y); ctx.stroke();
  G.rodTip = tip;
  // market kiosk
  ctx.fillStyle = '#5a3d24'; ctx.fillRect(1010, 128, 240, 52);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#e2603f' : '#ffe9c9';
    ctx.beginPath(); ctx.moveTo(1002 + i * 43, 128); ctx.lineTo(1012 + i * 43, 104);
    ctx.lineTo(1055 + i * 43, 104); ctx.lineTo(1045 + i * 43, 128); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#3a2817'; ctx.fillRect(1010, 158, 240, 8);
  text('TIDE MARKET', 1130, 144, 27, '#ffd65a', 'center');
  ['#7fd8f7', '#ffb703', '#8affd1', '#ff8fab'].forEach((c, i) => {
    ctx.fillStyle = c; rr(1024 + i * 56, 166, 40, 14, 4); ctx.fill();
  });
  buttons.push({ id: 'market', x: 1000, y: 96, w: 264, h: 88 });
}

function drawLineTo(x, y) {
  const tip = G.rodTip || { x: 498, y: 50 };
  ctx.strokeStyle = 'rgba(240,250,255,0.9)'; ctx.lineWidth = 2.5; ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.quadraticCurveTo((tip.x + x) / 2, Math.min(tip.y, y) - 30, x, y);
  ctx.stroke();
}

function drawHUD() {
  ctx.fillStyle = '#081426'; ctx.fillRect(0, 0, W, HUD);
  ctx.fillStyle = '#ffb703'; ctx.fillRect(0, HUD - 3, W, 3);
  text(`SCORE ${G.score}`, 22, 28, 30, '#ffe9a3');
  text(`🪙 ${G.coins}`, 300, 28, 30, '#ffd23f');
  text(`⏱ ${fmtTime(G.timeLeft)}`, 500, 28, 30, G.timeLeft < 30 ? '#ff6b6b' : '#bfe9ff');
  text(`DAY ${G.day}`, 665, 28, 28, '#8affd1');
  text(`🧺 ${G.basket.length} (${basketValue()}🪙)`, 795, 28, 26, '#eaf7ff');
  // seed box + mute
  rr(1006, 9, 196, 38, 9); ctx.fillStyle = editingSeed ? '#3a2c00' : '#123a52'; ctx.fill();
  ctx.strokeStyle = '#7fd8f7'; ctx.lineWidth = 2; ctx.stroke();
  text(editingSeed ? `SEED ${seedDraft}_` : `SEED ${seed} ✎`, 1104, 29, 23, '#cfeeff', 'center');
  buttons.push({ id: 'seed', x: 1006, y: 9, w: 196, h: 38 });
  button('mute', 1214, 9, 52, 38, muted ? '🔇' : '🔊', { size: 22 });
}

function drawPanel() {
  const g = ctx.createLinearGradient(0, PANEL, 0, H);
  g.addColorStop(0, '#2a1c10'); g.addColorStop(1, '#170f07');
  ctx.fillStyle = g; ctx.fillRect(0, PANEL, W, H - PANEL);
  ctx.fillStyle = '#ffb703'; ctx.fillRect(0, PANEL, W, 3);

  if (G.phase === 'choose') {
    ZONES.forEach((z, i) => button('zone' + i, 16 + i * 328, 622, 316, 42,
      `${i + 1} ${z.name} ${z.depth}`, { active: G.zone === i, size: 23 }));
    BAITS.forEach((b, i) => button('bait' + i, 16 + i * 328, 672, 316, 40,
      `${b.icon} ${b.name} · ${b.note}`, { active: G.bait === i, size: 21 }));
    button('cast', 1024, 620, 240, 54, '🎣 CAST', { fill: '#e2603f', size: 34 });
    button('market', 1024, 682, 116, 30, 'MARKET M', { size: 18 });
    button('dex', 1148, 682, 116, 30, 'FISHDEX F', { size: 18 });
  } else if (G.phase === 'power') {
    text('POWER — RELEASE TO CAST!', 640, 640, 32, '#ffe9a3', 'center');
    rr(240, 664, 800, 36, 10); ctx.fillStyle = '#0a1c30'; ctx.fill();
    const grad = ctx.createLinearGradient(240, 0, 1040, 0);
    grad.addColorStop(0, '#2ecc71'); grad.addColorStop(0.6, '#ffd23f'); grad.addColorStop(1, '#ff4757');
    ctx.fillStyle = grad; rr(244, 668, 792 * G.power / 100, 28, 8); ctx.fill();
    text(`${Math.round(G.power)}%`, 640, 683, 26, '#fff', 'center');
  } else if (G.phase === 'casting' || G.phase === 'wait') {
    text(G.phase === 'casting' ? 'Casting…' : 'Waiting for a bite…  (don\'t hook early!)',
      640, 652, 34, '#bfe9ff', 'center');
    text(`Depth: ${ZONES[G.zone].name} · Bait: ${BAITS[G.bait].name}`, 640, 692, 24, '#8affd1', 'center', 700);
  } else if (G.phase === 'bite') {
    const flash = Math.sin(G.t * 18) > 0;
    rr(340, 628, 600, 76, 14); ctx.fillStyle = flash ? '#ff4757' : '#c0392b'; ctx.fill();
    text('❗ HOOK NOW!  Click / SPACE', 640, 667, 40, '#fff', 'center');
  } else if (G.phase === 'fight' && G.fight) {
    const f = G.fight;
    text('TENSION', 92, 646, 26, '#ffe9a3', 'center');
    // segmented tension meter
    const mx = 180, mw = 920;
    [[0, 0.55, '#2ecc71'], [0.55, 0.8, '#ffd23f'], [0.8, 1, '#ff4757']].forEach(([a, b, c]) => {
      ctx.fillStyle = c; ctx.globalAlpha = 0.35; ctx.fillRect(mx + mw * a, 628, mw * (b - a), 34); ctx.globalAlpha = 1;
    });
    ctx.fillStyle = f.tension > 80 ? '#ff4757' : f.tension > 55 ? '#ffd23f' : '#2ecc71';
    ctx.fillRect(mx, 628, mw * Math.min(1, f.tension / 100), 34);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(mx, 628, mw, 34);
    text(`${Math.round(f.tension)}`, mx + mw / 2, 646, 26, '#081426', 'center');
    // distance progress
    text('FISH', 92, 692, 24, '#bfe9ff', 'center');
    rr(mx, 680, mw, 22, 8); ctx.fillStyle = '#0a1c30'; ctx.fill();
    ctx.fillStyle = '#4fc3ff'; rr(mx + 3, 683, (mw - 6) * (1 - f.distance / 95), 16, 7); ctx.fill();
    text(`${Math.max(0, f.distance).toFixed(0)} m to pier`, mx + mw / 2, 692, 21, '#fff', 'center');
    text(f.surge > 0 ? '⚠ SURGE — RELEASE!' : 'HOLD to reel · release in the red',
      640, 616 + 0, 1, 'transparent', 'center'); // (hint drawn over water below)
  } else {
    text(G.message || 'MOONLIT TIDE MARKET', 640, 666, 30, '#ffe9a3', 'center');
  }
}

function drawFightFish() {
  const f = G.fight; if (!f) return;
  const fish = f.fish, sp = fish.species;
  const len = 240 + fish.rarity * 55 + Math.min(90, fish.kg * 2.2);
  const x = 400 + f.distance * 7.2;
  const y = (BANDS[sp.zone][0] + BANDS[sp.zone][1]) / 2 + Math.sin(G.t * 5) * 12;
  const shake = f.surge > 0 ? Math.sin(G.t * 40) * 6 : 0;
  drawLineTo(x + len * 0.48, y);
  drawFish(x + shake, y, len, sp, -1, G.t * 1.6);
  // name plate
  const label = `${fish.name} · ${fish.kg.toFixed(1)} kg`;
  ctx.font = '900 40px Arial';
  const w = Math.max(ctx.measureText(label).width, 330) + 44;
  const px = Math.min(Math.max(x - w / 2, 12), W - w - 12), py = Math.max(HUD + 8, y - len / sp.ratio / 2 - 96);
  rr(px, py, w, 84, 14); ctx.fillStyle = 'rgba(4,16,32,0.88)'; ctx.fill();
  ctx.strokeStyle = RARITY_COLORS[fish.rarity]; ctx.lineWidth = 4; ctx.stroke();
  text(label, px + w / 2, py + 28, 40, '#fff', 'center');
  text(`★ ${RARITIES[fish.rarity].toUpperCase()} ★  worth ${fish.value} 🪙`,
    px + w / 2, py + 62, 27, RARITY_COLORS[fish.rarity], 'center');
  if (f.surge > 0) text('⚠ SURGE — RELEASE!', 640, PANEL - 34, 36, '#ff6b6b', 'center');
  else text('HOLD mouse / SPACE to reel', 640, PANEL - 34, 30, '#ffe9a3', 'center');
}

function overlayBox(w, h) {
  ctx.fillStyle = 'rgba(2,8,18,0.72)'; ctx.fillRect(0, 0, W, H);
  const x = (W - w) / 2, y = (H - h) / 2;
  rr(x, y, w, h, 20); ctx.fillStyle = '#0d2742'; ctx.fill();
  ctx.strokeStyle = '#ffb703'; ctx.lineWidth = 4; ctx.stroke();
  return { x, y };
}

function drawCaught() {
  const f = G.lastCatch; if (!f) return;
  const { x, y } = overlayBox(620, 400);
  text('🎉 CAUGHT!', x + 310, y + 44, 46, '#ffe9a3', 'center');
  drawFish(x + 310, y + 148, 330, f.species, 1, G.t * 1.4);
  text(`${f.name} · ${f.kg.toFixed(1)} kg`, x + 310, y + 238, 38, '#fff', 'center');
  text(`★ ${RARITIES[f.rarity].toUpperCase()} ★   +${f.value} 🪙 in basket`, x + 310, y + 282, 28, RARITY_COLORS[f.rarity], 'center');
  button('again', x + 40, y + 318, 260, 56, '🎣 CAST AGAIN', { fill: '#e2603f', size: 26 });
  button('market', x + 320, y + 318, 260, 56, '🏪 MARKET', { size: 26 });
}

function drawMarket() {
  const { x, y } = overlayBox(920, 520);
  text('🏪 TIDE MARKET', x + 460, y + 44, 44, '#ffd65a', 'center');
  text(`Basket: ${G.basket.length} fish = ${basketValue()} 🪙    Coins: ${G.coins} 🪙`,
    x + 460, y + 92, 30, '#eaf7ff', 'center');
  button('sell', x + 310, y + 118, 300, 54, `SELL ALL +${basketValue()} 🪙`,
    { fill: G.basket.length ? '#2ecc71' : '#345', size: 27 });
  UPGRADES.forEach((u, i) => {
    const cx = x + 36 + i * 292, cy = y + 200;
    rr(cx, cy, 268, 218, 16); ctx.fillStyle = '#123a52'; ctx.fill();
    ctx.strokeStyle = '#7fd8f7'; ctx.lineWidth = 2.5; ctx.stroke();
    text(`${u.icon} ${u.name}`, cx + 134, cy + 38, 34, '#ffe9a3', 'center');
    text(u.note, cx + 134, cy + 76, 21, '#bfe9ff', 'center', 700);
    for (let p = 0; p < MAX_LEVEL; p++) {
      ctx.fillStyle = p < G.levels[u.id] ? '#ffd23f' : '#274b63';
      ctx.beginPath(); ctx.arc(cx + 64 + p * 36, cy + 112, 13, 0, 6.29); ctx.fill();
    }
    const cost = upgradeCost(u.id, G.levels[u.id]);
    if (cost === null) text('MAX LEVEL', cx + 134, cy + 168, 28, '#8affd1', 'center');
    else button('buy_' + u.id, cx + 34, cy + 142, 200, 52, `UPGRADE ${cost} 🪙`,
      { fill: G.coins >= cost ? '#ffb703' : '#345', color: G.coins >= cost ? '#3a2400' : '#9db8c8', size: 25 });
  });
  button('close', x + 360, y + 442, 200, 52, 'CLOSE (M)', { size: 26 });
}

function drawDex() {
  const { x, y } = overlayBox(1060, 560);
  text(`📖 FISHDEX ${G.dex.size}/18   ·   🏪 TIDE MARKET 🪙 ${G.coins}`, x + 530, y + 40, 38, '#ffd65a', 'center');
  SPECIES.forEach((sp, i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const cx = x + 24 + col * 170, cy = y + 72 + row * 118;
    const known = G.dex.has(sp.name);
    rr(cx, cy, 160, 108, 12);
    ctx.fillStyle = known ? '#16405e' : '#0a1c30'; ctx.fill();
    ctx.strokeStyle = RARITY_COLORS[sp.rarity]; ctx.lineWidth = 2.5; ctx.stroke();
    drawFish(cx + 80, cy + 38, 104, sp, 1, G.t, 1, !known);
    if (known) {
      text(sp.name, cx + 80, cy + 76, 16.5, '#fff', 'center');
      text(RARITIES[sp.rarity], cx + 80, cy + 95, 16, RARITY_COLORS[sp.rarity], 'center');
    } else {
      text('? ? ?', cx + 80, cy + 76, 22, '#5d7a90', 'center');
      text(RARITIES[sp.rarity], cx + 80, cy + 95, 16, RARITY_COLORS[sp.rarity], 'center');
    }
  });
  // market strip: upgrades at a glance
  const sy = y + 436;
  text(`Basket ${G.basket.length} fish = ${basketValue()} 🪙`, x + 24, sy + 26, 25, '#eaf7ff');
  button('sell', x + 330, sy, 210, 50, 'SELL ALL', { fill: G.basket.length ? '#2ecc71' : '#345', size: 25 });
  UPGRADES.forEach((u, i) => {
    const cost = upgradeCost(u.id, G.levels[u.id]);
    button('buy_' + u.id, x + 556 + i * 162, sy, 152, 50,
      `${u.icon} Lv${G.levels[u.id]}${cost ? ' · ' + cost + '🪙' : ' MAX'}`, { size: 20 });
  });
  button('close', x + 440, y + 498, 180, 46, 'CLOSE (F)', { size: 24 });
}

function drawDayEnd() {
  const { x, y } = overlayBox(860, 540);
  text(`🌙 DAY ${G.day} — WHAT THE DAY WAS WORTH`, x + 430, y + 46, 38, '#ffd65a', 'center');
  const targetDone = G.target.kind === 'catch' ? G.caughtToday >= G.target.n
    : G.target.kind === 'coins' ? G.earnedToday >= G.target.n
    : G.log.some(f => f.rarity >= 2);
  text(`Target: ${G.target.label}  ${targetDone ? '✅ DONE' : '— missed'}`, x + 430, y + 92, 27,
    targetDone ? '#8affd1' : '#ffb59d', 'center');
  text(`Caught ${G.caughtToday} fish · Earned ${G.earnedToday} 🪙 · Score ${G.score}`,
    x + 430, y + 132, 29, '#eaf7ff', 'center');
  if (G.bestToday) text(`Best: ${G.bestToday.name} ${G.bestToday.kg.toFixed(1)} kg (${G.bestToday.value} 🪙)`,
    x + 430, y + 170, 27, RARITY_COLORS[G.bestToday.rarity], 'center');
  text('— catch log —', x + 430, y + 208, 23, '#8fb8cc', 'center', 700);
  G.log.slice(-7).forEach((f, i) => {
    text(`${f.name} · ${f.kg.toFixed(1)} kg · ${RARITIES[f.rarity]} · ${f.value} 🪙`,
      x + 430, y + 240 + i * 32, 25, RARITY_COLORS[f.rarity], 'center');
  });
  button('nextday', x + 280, y + 472, 300, 54, '▶ NEXT DAY', { fill: '#e2603f', size: 30 });
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#050b16'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(view.s, 0, 0, view.s, view.ox, view.oy);
  buttons = [];
  drawScene();
  if (G.phase === 'casting' || G.phase === 'wait' || G.phase === 'bite') {
    const bobY = G.bobber.y + Math.sin(G.t * 3.2) * 5;
    drawLineTo(G.bobber.x, bobY);
    ctx.fillStyle = '#ff4757'; ctx.beginPath(); ctx.arc(G.bobber.x, bobY, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(G.bobber.x, bobY - 5, 8, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,0.7)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(G.bobber.x, bobY + 8, 30 + Math.sin(G.t * 4) * 7, 8, 0, 0, 6.29); ctx.stroke();
    if (G.phase === 'bite') {
      text('!', G.bobber.x, bobY - 78, 110, '#ffd23f', 'center');
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(G.bobber.x, bobY, 44 + Math.sin(G.t * 16) * 8, 0, 6.29); ctx.stroke();
    }
  }
  if (G.phase === 'fight') drawFightFish();
  if (G.message && G.messageT > 0 && G.phase === 'choose')
    text(G.message, 640, PANEL - 30, 30, '#ffe9a3', 'center');
  drawPanel();
  drawHUD();
  if (G.phase === 'caught' && !G.overlay) drawCaught();
  if (G.overlay === 'market') drawMarket();
  if (G.overlay === 'dex') drawDex();
  if (G.overlay === 'dayend') drawDayEnd();
  if (G.paused) {
    ctx.fillStyle = 'rgba(2,8,18,0.7)'; ctx.fillRect(0, 0, W, H);
    text('⏸ PAUSED', 640, 320, 64, '#ffe9a3', 'center');
    text('P resume · R restart · Space cast/hook/reel · 1/2/3 depth · B bait · M market · F fishdex',
      640, 386, 25, '#bfe9ff', 'center', 700);
  }
  canvas.style.cursor = buttons.some(b => mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h)
    ? 'pointer' : 'default';
}

// ---------- game flow ----------
function startPower() { if (G.phase === 'choose' && !G.overlay) { G.phase = 'power'; G.power = 0; G.powerDir = 1; } }
function releaseCast() {
  if (G.phase !== 'power') return;
  G.phase = 'casting'; G.castT = 0.7;
  const [y0, y1] = BANDS[G.zone];
  G.bobber = { x: 540 + G.power * 5.2, y: (y0 + y1) / 2 };
  beep(520, 0.15, 'sine', 0.08);
}
function hookAttempt() {
  if (G.phase === 'wait') { escape('Too soon! The fish fled…'); }
  else if (G.phase === 'bite') {
    G.fight = createFight(G.rng, G.pendingFish, G.levels);
    G.phase = 'fight'; beep(880, 0.18, 'square', 0.1);
    say(`Hooked a ${G.pendingFish.name}!`);
  }
}
function escape(msg) {
  G.phase = 'choose'; G.fight = null; G.pendingFish = null; say(msg); beep(220, 0.25, 'sawtooth', 0.07);
}
function landFish() {
  const f = G.fight.fish;
  G.basket.push(f); G.log.push(f); G.dex.add(f.name);
  G.score += f.score; G.caughtToday++; G.totalCaught++;
  if (!G.bestToday || f.value > G.bestToday.value) G.bestToday = f;
  G.lastCatch = f; G.fight = null; G.phase = 'caught';
  beep(660, 0.15); setTimeout(() => beep(990, 0.2), 130);
  say(`Caught ${f.name}, ${f.kg.toFixed(1)} kg!`);
}
function sellAll() {
  if (!G.basket.length) return;
  const v = basketValue();
  G.coins += v; G.earnedToday += v; G.basket = [];
  beep(1320, 0.15); say(`Sold for ${v} coins!`);
}
function buy(id) {
  const cost = upgradeCost(id, G.levels[id]);
  if (cost === null || G.coins < cost) { beep(180, 0.15, 'square', 0.06); return; }
  G.coins -= cost; G.levels[id]++;
  beep(1040, 0.18); say(`${id.toUpperCase()} upgraded to Lv${G.levels[id]}!`);
}
function nextDay() {
  G.day++; G.timeLeft = 300; G.caughtToday = 0; G.earnedToday = 0;
  G.bestToday = null; G.log = []; G.overlay = null; G.phase = 'choose';
  G.target = dailyTarget(G.rng, G.day);
  say(`Day ${G.day} — target: ${G.target.label}`);
}
function endDay() { G.overlay = 'dayend'; G.phase = 'choose'; }

function act(id) {
  if (id.startsWith('zone') && G.phase === 'choose' && !G.overlay) G.zone = +id.slice(4);
  else if (id.startsWith('bait')) G.bait = +id.slice(4);
  else if (id === 'cast') startPower();
  else if (id === 'market') { if (G.phase === 'caught') G.phase = 'choose'; G.overlay = 'market'; }
  else if (id === 'dex') G.overlay = 'dex';
  else if (id === 'close') G.overlay = null;
  else if (id === 'sell') sellAll();
  else if (id.startsWith('buy_')) buy(id.slice(4));
  else if (id === 'again') { G.phase = 'choose'; }
  else if (id === 'nextday') nextDay();
  else if (id === 'mute') muted = !muted;
  else if (id === 'seed') { editingSeed = true; seedDraft = ''; }
}

function update(dt) {
  if (G.paused) return;
  G.t += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.staging) return;
  const timed = ['choose', 'power', 'casting', 'wait', 'bite', 'fight'].includes(G.phase) && !G.overlay;
  if (timed) {
    G.timeLeft -= dt;
    if (G.timeLeft <= 0) {
      G.timeLeft = 0;
      if (G.phase === 'choose') { endDay(); return; }
    }
  }
  if (G.phase === 'power') {
    G.power += G.powerDir * 95 * dt;
    if (G.power >= 100) { G.power = 100; G.powerDir = -1; }
    if (G.power <= 0) { G.power = 0; G.powerDir = 1; }
  } else if (G.phase === 'casting') {
    G.castT -= dt;
    if (G.castT <= 0) {
      G.phase = 'wait';
      G.pendingFish = pickFish(G.rng, G.zone, G.bait, G.levels.lure);
      G.biteIn = biteDelay(G.rng);
      beep(440, 0.1, 'sine', 0.06);
    }
  } else if (G.phase === 'wait') {
    G.biteIn -= dt;
    if (G.biteIn <= 0) { G.phase = 'bite'; G.hookIn = HOOK_WINDOW; beep(1560, 0.2, 'square', 0.12); }
  } else if (G.phase === 'bite') {
    G.hookIn -= dt;
    if (G.hookIn <= 0) escape('Too late — it slipped away…');
  } else if (G.phase === 'fight' && G.fight) {
    const holding = mouse.down || keys[' '];
    stepFight(G.fight, dt, holding);
    if (G.fight.done) {
      if (G.fight.caught) landFish();
      else escape('💥 Line snapped! Ease off in the red.');
    }
  }
  if (G.timeLeft <= 0 && G.phase === 'choose' && !G.overlay) endDay();
}

// ---------- input ----------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - r.left) - view.ox) / view.s;
  mouse.y = ((e.clientY - r.top) - view.oy) / view.s;
}
canvas.addEventListener('pointermove', toGame);
canvas.addEventListener('pointerdown', e => {
  toGame(e); mouse.down = true;
  if (G.paused) return;
  const hit = [...buttons].reverse().find(b =>
    mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h);
  if (hit && !(G.phase === 'fight')) { act(hit.id); return; }
  if (G.phase === 'wait' || G.phase === 'bite') hookAttempt();
});
addEventListener('pointerup', () => {
  const wasDown = mouse.down; mouse.down = false;
  if (wasDown && G.phase === 'power') releaseCast();
});
addEventListener('keydown', e => {
  const k = e.key;
  if (editingSeed) {
    if (/^[0-9]$/.test(k) && seedDraft.length < 9) seedDraft += k;
    else if (k === 'Backspace') seedDraft = seedDraft.slice(0, -1);
    else if (k === 'Enter') { editingSeed = false; if (seedDraft) { newGame(parseInt(seedDraft, 10)); say(`Seed ${seed} — new run`); } }
    else if (k === 'Escape') editingSeed = false;
    return;
  }
  if (k === ' ') {
    e.preventDefault();
    if (!keys[' ']) {
      if (G.phase === 'choose' && !G.overlay) startPower();
      else if (G.phase === 'wait' || G.phase === 'bite') hookAttempt();
      else if (G.phase === 'caught') G.phase = 'choose';
    }
    keys[' '] = true; return;
  }
  const lk = k.toLowerCase();
  if (lk === 'p') G.paused = !G.paused;
  else if (lk === 'r') { const s = seed; newGame(s); say('Restarted'); }
  else if (['1', '2', '3'].includes(k) && G.phase === 'choose') G.zone = +k - 1;
  else if (lk === 'b' && G.phase === 'choose') G.bait = (G.bait + 1) % 3;
  else if (lk === 'm') { if (G.phase === 'caught') G.phase = 'choose'; G.overlay = G.overlay === 'market' ? null : 'market'; }
  else if (lk === 'f') G.overlay = G.overlay === 'dex' ? null : 'dex';
  else if (k === 'Escape') G.overlay = null;
});
addEventListener('keyup', e => {
  if (e.key === ' ') { keys[' '] = false; if (G.phase === 'power') releaseCast(); }
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__tide = {
  snapshot: () => ({
    phase: G.phase, overlay: G.overlay, paused: G.paused, seed,
    zone: G.zone, bait: G.bait, coins: G.coins, score: G.score, day: G.day,
    timeLeft: Math.round(G.timeLeft), basket: G.basket.length, basketValue: basketValue(),
    totalCaught: G.totalCaught, dex: G.dex.size, levels: { ...G.levels },
    tension: G.fight ? Math.round(G.fight.tension) : null,
    distance: G.fight ? Math.round(G.fight.distance) : null,
    surge: G.fight ? G.fight.surge > 0 : false,
    fish: G.fight ? G.fight.fish.name : (G.lastCatch ? G.lastCatch.name : null),
    target: G.target.label,
  }),
  buttons: () => buttons.map(b => ({ ...b })),
};
statusEl.textContent = 'Moonlit Tide Market: pick a depth and bait, hold CAST, hook on the exclamation mark, reel while keeping tension out of the red.';
