'use strict';
/* ===== 復古像素吃豆人 ===== */
const COLS = 19, ROWS = 21, T = 16;
const MAP = [
  "###################",
  "#........#........#",
  "#o##.###.#.###.##o#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.###.#.###.####",
  "####.#.......#.####",
  "####.#.##-##.#.####",
  "    . .#   #. .    ",
  "####.#.#####.#.####",
  "####.#.......#.####",
  "####.###.#.###.####",
  "#........#........#",
  "#.##.###.#.###.##.#",
  "#o.#.....P.....#.o#",
  "##.#.#.#####.#.#.##",
  "#....#...#...#....#",
  "#.######.#.######.#",
  "#.................#",
  "###################"
];
const DIRS = [{x:0,y:-1},{x:-1,y:0},{x:0,y:1},{x:1,y:0}];
const mod = (a, n) => ((a % n) + n) % n;
const tileAt = (x, y) => (y < 0 || y >= ROWS) ? '#' : MAP[y][mod(x, COLS)];
function canWalk(x, y, door) {
  const c = tileAt(x, y);
  if (c === '#') return false;
  if (c === '-') return !!door;
  return true;
}

/* ---- DOM ---- */
const $ = id => document.getElementById(id);
const cv = $('game'), ctx = cv.getContext('2d');
cv.width = COLS * T; cv.height = ROWS * T;
ctx.imageSmoothingEnabled = false;

/* ---- storage ---- */
function loadHi() { try { return parseInt(localStorage.getItem('retroPacHi') || '0', 10) || 0; } catch (e) { return 0; } }
function saveHi(v) { try { localStorage.setItem('retroPacHi', String(v)); } catch (e) {} }

/* ---- Audio (全部包 try-catch) ---- */
let AC = null, master = null, muted = false, wakaToggle = false;
try { muted = localStorage.getItem('retroPacMute') === '1'; } catch (e) {}
function initAudio() {
  try {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) { AC = new C(); master = AC.createGain(); master.gain.value = 0.22; master.connect(AC.destination); }
    }
    if (AC && AC.state === 'suspended') { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) { AC = null; master = null; }
}
function tone(f, d, type, v, f2, delay) {
  try {
    if (!AC || !master || muted) return;
    const t = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v || 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + d + 0.03);
  } catch (e) {}
}
const sfx = {
  waka() { wakaToggle = !wakaToggle; wakaToggle ? tone(300, 0.1, 'triangle', 0.7, 560) : tone(560, 0.1, 'triangle', 0.7, 300); },
  power() { tone(180, 0.35, 'square', 0.4, 900); },
  ghost() { tone(300, 0.3, 'sawtooth', 0.4, 1400); },
  death() { for (let i = 0; i < 8; i++) tone(700 - i * 70, 0.16, 'square', 0.4, 500 - i * 55, i * 0.15); },
  clear() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.4, null, i * 0.14)); },
  start() { [262, 523, 392, 330, 523, 392, 330].forEach((f, i) => tone(f, 0.13, 'square', 0.35, null, i * 0.14)); },
  life() { [784, 988, 1175].forEach((f, i) => tone(f, 0.12, 'square', 0.4, null, i * 0.1)); }
};

/* ---- 迷宮預渲染 ---- */
function buildMaze(color) {
  const c = document.createElement('canvas'); c.width = COLS * T; c.height = ROWS * T;
  const g = c.getContext('2d');
  g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 4;
  const isW = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS && MAP[y][x] === '#';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const ch = MAP[y][x], px = x * T, py = y * T;
    if (ch === '-') { g.fillStyle = '#ffb8ff'; g.shadowColor = '#ffb8ff'; g.fillRect(px, py + 6, T, 3); g.fillStyle = color; g.shadowColor = color; continue; }
    if (ch !== '#') continue;
    const open = (dx, dy) => { const nx = x + dx, ny = y + dy; if (ny < 0 || ny >= ROWS) return false; return !isW(mod(nx, COLS), ny); };
    if (open(0, -1)) g.fillRect(px, py, T, 2);
    if (open(0, 1)) g.fillRect(px, py + T - 2, T, 2);
    if (open(-1, 0)) g.fillRect(px, py, 2, T);
    if (open(1, 0)) g.fillRect(px + T - 2, py, 2, T);
  }
  return c;
}
const mazeBlue = buildMaze('#2f4bff'), mazeWhite = buildMaze('#ffffff');

/* ---- BFS：幽靈回家路線 ---- */
const HOME = { x: 9, y: 9 };
const DIST = Array.from({ length: ROWS }, () => Array(COLS).fill(1e9));
(function () {
  const q = [[HOME.x, HOME.y]]; DIST[HOME.y][HOME.x] = 0;
  while (q.length) {
    const [x, y] = q.shift();
    for (const d of DIRS) {
      const nx = mod(x + d.x, COLS), ny = y + d.y;
      if (ny < 0 || ny >= ROWS || !canWalk(nx, ny, true) || DIST[ny][nx] < 1e9) continue;
      DIST[ny][nx] = DIST[y][x] + 1; q.push([nx, ny]);
    }
  }
})();

/* ---- 遊戲狀態 ---- */
let state = 'title', stateT = 0, paused = false, elapsed = 0;
let score = 0, hi = loadHi(), level = 1, lives = 4, extraGiven = false;
let food, dotsLeft, pac, ghosts, fright = 0, combo = 0, modeT = 0, buf = null, bufT = 0, popups = [];

const GHOST_DEF = [
  { name: 'blinky', color: '#ff0000', home: [9, 7], corner: [16, -2], rel: 0 },
  { name: 'pinky', color: '#ffb8ff', home: [9, 9], corner: [2, -2], rel: 1.5 },
  { name: 'inky', color: '#00ffff', home: [8, 9], corner: [18, 22], rel: 4 },
  { name: 'clyde', color: '#ffb852', home: [10, 9], corner: [0, 22], rel: 7 }
];
const pacSpeed = () => 5.0;
const ghostBase = () => Math.min(3.4 + (level - 1) * 0.4, 5.0);
const frightTime = () => Math.max(3, 8 - (level - 1));

function resetLevel() {
  food = MAP.map(r => [...r].map(c => c === '.' ? 1 : c === 'o' ? 2 : 0));
  dotsLeft = 0; food.forEach(r => r.forEach(v => { if (v) dotsLeft++; }));
  resetActors();
}
function resetActors() {
  pac = { tx: 9, ty: 15, dx: 0, dy: 0, prog: 0, fx: -1, fy: 0, mouth: 0 };
  ghosts = GHOST_DEF.map((d, i) => ({
    id: i, color: d.color, tx: d.home[0], ty: d.home[1], dx: i === 0 ? -1 : 0, dy: 0, prog: 0,
    state: i === 0 ? 'normal' : 'house', fright: false, release: d.rel * Math.max(0.5, 1 - (level - 1) * 0.12), fx: 0, fy: 1, corner: d.corner
  }));
  fright = 0; combo = 0; modeT = 0; buf = null; popups = [];
}

function updateHud() {
  $('score').textContent = score; $('hi').textContent = Math.max(hi, score);
  $('level').textContent = level;
  const L = $('lives'); L.innerHTML = '';
  for (let i = 0; i < Math.max(0, lives); i++) L.appendChild(document.createElement('i'));
  $('btnMute').textContent = muted ? '🔇' : '🔊';
}
function addScore(n) {
  score += n;
  if (!extraGiven && score >= 10000) { extraGiven = true; lives++; sfx.life(); }
  if (score > hi) { hi = score; }
  updateHud();
}

/* ---- 移動 ---- */
function advance(e, dist, choose, onTile) {
  let guard = 0;
  while (dist > 1e-6 && guard++ < 20) {
    if (e.prog === 0) { choose(e); if (!e.dx && !e.dy) return; }
    const step = Math.min(dist, 1 - e.prog);
    e.prog += step; dist -= step;
    if (e.prog >= 1 - 1e-9) {
      e.tx = mod(e.tx + e.dx, COLS); e.ty += e.dy; e.prog = 0;
      onTile(e);
    }
  }
}
function reverse(e) {
  if (e.prog > 0) { e.tx = mod(e.tx + e.dx, COLS); e.ty += e.dy; e.prog = 1 - e.prog; }
  e.dx = -e.dx; e.dy = -e.dy;
}

function setDir(i) {
  const d = DIRS[i]; buf = d; bufT = 3;
  if (state === 'play' && !paused && (pac.dx || pac.dy) && pac.dx === -d.x && pac.dy === -d.y) { reverse(pac); pac.fx = pac.dx; pac.fy = pac.dy; buf = null; }
}
function pacChoose(e) {
  if (buf && canWalk(e.tx + buf.x, e.ty + buf.y, false)) { e.dx = buf.x; e.dy = buf.y; buf = null; }
  if ((e.dx || e.dy) && !canWalk(e.tx + e.dx, e.ty + e.dy, false)) { e.dx = 0; e.dy = 0; }
  if (e.dx || e.dy) { e.fx = e.dx; e.fy = e.dy; }
}
function pacTile(e) {
  const v = food[e.ty][e.tx];
  if (!v) return;
  food[e.ty][e.tx] = 0; dotsLeft--;
  if (v === 1) { addScore(10); sfx.waka(); }
  else {
    addScore(50); sfx.power();
    fright = frightTime(); combo = 0;
    ghosts.forEach(g => { if (g.state !== 'eaten') { g.fright = true; if (g.state === 'normal') reverse(g); } });
  }
  if (dotsLeft <= 0) { state = 'clear'; stateT = 0; sfx.clear(); }
}

function ghostSpeed(g) {
  if (g.state === 'eaten') return 9;
  if (g.state === 'leaving') return 3;
  if (g.fright) return 2.4;
  return ghostBase();
}
function targetOf(g) {
  const inScatter = modeT % (level <= 2 ? 22 : 25) < (level <= 2 ? 7 : 5);
  if (inScatter) return g.corner;
  const px = pac.tx + pac.dx * pac.prog, py = pac.ty + pac.dy * pac.prog;
  if (g.id === 0) return [px, py];
  if (g.id === 1) return [px + pac.fx * 4, py + pac.fy * 4];
  if (g.id === 2) { const b = ghosts[0]; return [2 * (px + pac.fx * 2) - b.tx, 2 * (py + pac.fy * 2) - b.ty]; }
  return Math.hypot(px - g.tx, py - g.ty) > 8 ? [px, py] : g.corner;
}
function ghostChoose(g) {
  const hasDir = g.dx || g.dy;
  const door = g.state === 'eaten' || g.state === 'leaving';
  let opts = [];
  for (const d of DIRS) {
    if (hasDir && g.state !== 'eaten' && d.x === -g.dx && d.y === -g.dy) continue;
    if (canWalk(g.tx + d.x, g.ty + d.y, door)) opts.push(d);
  }
  if (!opts.length && hasDir && canWalk(g.tx - g.dx, g.ty - g.dy, door)) opts.push({ x: -g.dx, y: -g.dy });
  if (!opts.length) { g.dx = 0; g.dy = 0; return; }
  let pick;
  if (g.state === 'eaten') {
    pick = opts.reduce((a, b) => DIST[b.y + g.ty][mod(b.x + g.tx, COLS)] < DIST[a.y + g.ty][mod(a.x + g.tx, COLS)] ? b : a);
  } else if (g.state === 'leaving') {
    pick = byTarget(g, opts, [9, 7]);
  } else if (g.fright || (level <= 2 && (g.id === 1 || g.id === 3) && Math.random() < 0.35)) {
    pick = opts[Math.floor(Math.random() * opts.length)];
  } else pick = byTarget(g, opts, targetOf(g));
  g.dx = pick.x; g.dy = pick.y; g.fx = g.dx; g.fy = g.dy;
}
function byTarget(g, opts, t) {
  let best = opts[0], bd = 1e9;
  for (const d of opts) { const dd = (g.tx + d.x - t[0]) ** 2 + (g.ty + d.y - t[1]) ** 2; if (dd < bd) { bd = dd; best = d; } }
  return best;
}
function ghostTile(g) {
  if (g.state === 'eaten' && g.tx === HOME.x && g.ty === HOME.y) { g.state = 'leaving'; g.fright = false; g.dx = 0; g.dy = 0; }
  else if (g.state === 'leaving' && g.ty <= 7 && g.tx === 9) g.state = 'normal';
}
function wrapDist(ax, ay, bx, by) {
  let dx = Math.abs(ax - bx); if (dx > COLS / 2) dx = COLS - dx;
  return Math.hypot(dx, ay - by);
}
function posOf(e) { return [mod(e.tx + e.dx * e.prog, COLS), e.ty + e.dy * e.prog]; }

/* ---- 更新 ---- */
function update(dt) {
  elapsed += dt; stateT += dt;
  if (state === 'ready') { if (stateT > 2.2) { state = 'play'; } return; }
  if (state === 'clear') {
    if (stateT > 2.4) { level++; resetLevel(); updateHud(); state = 'ready'; stateT = 0; }
    return;
  }
  if (state === 'dying') {
    if (stateT > 2.0) {
      if (lives <= 0) { state = 'gameover'; stateT = 0; showGameOver(); }
      else { resetActors(); state = 'ready'; stateT = 0; }
    }
    return;
  }
  if (state !== 'play') return;

  bufT -= dt; if (bufT <= 0) buf = null;
  const before = pac.prog;
  advance(pac, pacSpeed() * dt, pacChoose, pacTile);
  if (state !== 'play') return;
  if (pac.dx || pac.dy || pac.prog !== before) pac.mouth += dt * 14;

  if (fright > 0) { fright -= dt; if (fright <= 0) { fright = 0; ghosts.forEach(g => g.fright = false); } }
  else modeT += dt;

  for (const g of ghosts) {
    if (g.state === 'house') { g.release -= dt; if (g.release <= 0) g.state = 'leaving'; continue; }
    advance(g, ghostSpeed(g) * dt, ghostChoose, ghostTile);
  }

  const [px, py] = posOf(pac);
  for (const g of ghosts) {
    if (g.state === 'house' || g.state === 'eaten') continue;
    const [gx, gy] = posOf(g);
    if (wrapDist(px, py, gx, gy) < 0.7) {
      if (g.fright) {
        g.state = 'eaten'; g.fright = false;
        const pts = 200 * Math.pow(2, Math.min(combo, 3)); combo++;
        addScore(pts); sfx.ghost();
        popups.push({ x: gx, y: gy, t: 0.8, s: String(pts) });
      } else {
        state = 'dying'; stateT = 0; lives--; updateHud(); sfx.death();
        if (score >= hi) saveHi(hi);
        return;
      }
    }
  }
  popups = popups.filter(p => (p.t -= dt) > 0);
}

/* ---- 繪圖 ---- */
const GH = ["....######....", "..##########..", ".############.", ".############.", "##############", "##############", "##############",
  "##############", "##############", "##############", "##############", "##############"];
const SK = [["###..####..###", "##....##....##"], ["##..####..####", "#....####....#"]];
function drawGhost(g, px, py) {
  const x0 = Math.round(px * T + T / 2 - 7), y0 = Math.round(py * T + T / 2 - 7);
  let col = g.color;
  if (g.state !== 'eaten') {
    if (g.fright) col = (fright < 2 && Math.floor(elapsed * 6) % 2) ? '#ffffff' : '#2121de';
    ctx.fillStyle = col;
    GH.forEach((r, j) => { for (let i = 0; i < 14; i++) if (r[i] === '#') ctx.fillRect(x0 + i, y0 + j, 1, 1); });
    const sk = SK[Math.floor(elapsed * 8) % 2];
    sk.forEach((r, j) => { for (let i = 0; i < 14; i++) if (r[i] === '#') ctx.fillRect(x0 + i, y0 + 12 + j, 1, 1); });
  }
  if (g.fright && g.state !== 'eaten') {
    ctx.fillStyle = (col === '#ffffff') ? '#f00' : '#ffb8ae';
    ctx.fillRect(x0 + 4, y0 + 5, 2, 2); ctx.fillRect(x0 + 8, y0 + 5, 2, 2);
    for (let i = 0; i < 6; i++) ctx.fillRect(x0 + 2 + i * 2, y0 + 10 + (i % 2), 2, 1);
  } else {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x0 + 3, y0 + 4, 3, 4); ctx.fillRect(x0 + 8, y0 + 4, 3, 4);
    ctx.fillStyle = '#2121ff';
    const ox = g.fx > 0 ? 1 : g.fx < 0 ? 0 : 0.5, oy = g.fy > 0 ? 2 : g.fy < 0 ? 0 : 1;
    ctx.fillRect(Math.round(x0 + 3 + ox), y0 + 4 + oy, 2, 2); ctx.fillRect(Math.round(x0 + 8 + ox), y0 + 4 + oy, 2, 2);
  }
}
function drawPac(px, py, half) {
  const cx0 = Math.round(px * T + T / 2), cy0 = Math.round(py * T + T / 2);
  const face = Math.atan2(pac.fy, pac.fx);
  ctx.fillStyle = '#ffe600';
  for (let j = -7; j < 7; j++) for (let i = -7; i < 7; i++) {
    const cx = i + 0.5, cy = j + 0.5;
    if (cx * cx + cy * cy > 49) continue;
    let d = Math.atan2(cy, cx) - face; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < half) continue;
    ctx.fillRect(cx0 + i, cy0 + j, 1, 1);
  }
}
function text(s, x, y, col, size) {
  ctx.font = 'bold ' + (size || 10) + 'px "Courier New",monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}
function draw() {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (state === 'title') { ctx.drawImage(mazeBlue, 0, 0); return; }
  const flash = state === 'clear' && Math.floor(stateT * 5) % 2;
  ctx.drawImage(flash ? mazeWhite : mazeBlue, 0, 0);
  if (!pac) return;
  // 豆子
  const blink = Math.floor(elapsed * 4) % 2;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const v = food[y][x]; if (!v) continue;
    const cx = x * T + T / 2, cy = y * T + T / 2;
    if (v === 1) { ctx.fillStyle = '#ffb8ae'; ctx.fillRect(cx - 1, cy - 1, 3, 3); }
    else if (blink || state !== 'play') { ctx.fillStyle = '#ffb8ae'; ctx.fillRect(cx - 3, cy - 5, 6, 10); ctx.fillRect(cx - 5, cy - 3, 10, 6); ctx.fillRect(cx - 4, cy - 4, 8, 8); }
  }
  const showGhosts = state !== 'dying' || stateT < 0.6;
  const wrapDraw = (p, fn) => { fn(p[0], p[1]); if (p[0] < 0.6) fn(p[0] + COLS, p[1]); if (p[0] > COLS - 1.6) fn(p[0] - COLS, p[1]); };
  if (state !== 'clear' && showGhosts) ghosts.forEach(g => { if (g.state === 'house' || true) wrapDraw(posOf(g), (x, y) => drawGhost(g, x, y + (g.state === 'house' ? Math.sin(elapsed * 8 + g.id) * 0.12 : 0))); });
  // 吃豆人
  let half = 0.15 + (Math.sin(pac.mouth) * 0.5 + 0.5) * 0.75;
  if (state === 'dying') { if (stateT < 0.6) half = 0.5; else half = Math.min(Math.PI + 0.1, ((stateT - 0.6) / 1.2) * (Math.PI + 0.1)); }
  if (state === 'ready') half = 0.6;
  if (!(state === 'dying' && half > Math.PI)) wrapDraw(posOf(pac), (x, y) => drawPac(x, y, half));
  popups.forEach(p => text(p.s, p.x * T + T / 2, p.y * T + T / 2, '#0ff', 9));
  if (state === 'ready') { ctx.fillStyle = '#000'; ctx.fillRect(7 * T, 10.2 * T + 8 - 7, 5 * T, 14); text('READY!', COLS * T / 2, 10.2 * T + 8, '#ffe600', 11); }
}

/* ---- 流程控制 ---- */
function show(id, on) { $(id).classList.toggle('hidden', !on); }
function startGame() {
  initAudio();
  try { sfx.start(); } catch (e) {}
  score = 0; lives = 4; level = 1; extraGiven = false;
  resetLevel(); updateHud();
  show('titleO', false); show('overO', false); show('pauseO', false);
  paused = false; state = 'ready'; stateT = -1.6; // 開場多等一下讓開場音樂播完
}
function showGameOver() {
  saveHi(hi); $('finalScore').textContent = '分數 ' + score + (score >= hi && score > 0 ? '　新紀錄！' : '');
  show('overO', true);
}
function setPause(p) {
  if (state !== 'play' && state !== 'ready') return;
  paused = p; show('pauseO', p);
  if (p) { try { if (AC && AC.state === 'running') AC.suspend(); } catch (e) {} } else initAudio();
}
function toTitle() { paused = false; state = 'title'; show('pauseO', false); show('overO', false); show('titleO', true); }

/* ---- 輸入 ---- */
const KEYS = { ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3, w: 0, a: 1, s: 2, d: 3, W: 0, A: 1, S: 2, D: 3 };
window.addEventListener('keydown', e => {
  if (e.key in KEYS) { e.preventDefault(); if (state === 'play' || state === 'ready') setDir(KEYS[e.key]); }
  else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); setPause(!paused); }
  else if (e.key === 'Enter' && state === 'title') startGame();
  else if (e.key === 'm' || e.key === 'M') toggleMute();
});
let sx = 0, sy = 0;
window.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
window.addEventListener('touchmove', e => {
  e.preventDefault();
  if (paused || (state !== 'play' && state !== 'ready')) return;
  const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
  setDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 1) : (dy > 0 ? 2 : 0));
  sx = t.clientX; sy = t.clientY;
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('contextmenu', e => e.preventDefault());

document.querySelectorAll('.dbtn').forEach(b => {
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('active'); if (state === 'play' || state === 'ready') setDir(+b.dataset.d); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, () => b.classList.remove('active')));
});
function toggleMute() {
  muted = !muted; try { localStorage.setItem('retroPacMute', muted ? '1' : '0'); } catch (e) {}
  initAudio(); updateHud();
}
$('btnStart').addEventListener('click', startGame);
$('btnAgain').addEventListener('click', startGame);
$('btnResume').addEventListener('click', () => setPause(false));
$('btnQuit').addEventListener('click', toTitle);
$('btnPause').addEventListener('click', () => setPause(!paused));
$('btnMute').addEventListener('click', toggleMute);
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });

/* ---- 版面 ---- */
function fit() {
  const vh = (window.visualViewport ? window.visualViewport.height : window.innerHeight) / 100;
  document.documentElement.style.setProperty('--dvh', vh + 'px');
  const st = $('stage'), w = st.clientWidth - 4, h = st.clientHeight - 8;
  if (w <= 0 || h <= 0) return;
  const s = Math.min(w / cv.width, h / cv.height);
  cv.style.width = Math.floor(cv.width * s) + 'px'; cv.style.height = Math.floor(cv.height * s) + 'px';
}
window.addEventListener('resize', fit);
if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
setInterval(fit, 1000); window.addEventListener('orientationchange', () => setTimeout(fit, 150));

/* ---- 主迴圈（永遠先排下一幀，錯誤不會讓遊戲卡死） ---- */
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  try {
    let dt = (now - last) / 1000; last = now;
    if (!(dt > 0) || dt > 0.05) dt = 0.05;
    if (!paused) update(dt);
    draw();
  } catch (e) { console.error(e); }
}
resetLevel(); updateHud(); fit();
requestAnimationFrame(loop);
try { if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('service-worker.js').catch(() => {})); } catch (e) {}
