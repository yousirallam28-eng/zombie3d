/* ============================================================
   نجاة من الزومبي 3D  —  Zombie Survival 3D
   Three.js · single arena · waves · touch + keyboard
   ============================================================ */
(function () {
'use strict';

/* ---------------- utils ---------------- */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const $ = (id) => document.getElementById(id);
const COARSE = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
const IS_TOUCH = COARSE || 'ontouchstart' in window;
const IS_MOBILE = IS_TOUCH || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
const MAX_DPR = IS_MOBILE ? 1.5 : 2;

function fmt(n) { return String(Math.round(n)); }

/* ---------------- audio (all synthesized) ---------------- */
const GROWL_RANGE = {
  walker: [60, 85], runner: [95, 130], brute: [40, 58], boss: [30, 46],
  crawler: [125, 165], exploder: [70, 95], armored: [52, 72], jumper: [100, 140],
  spitter: [80, 110], screamer: [135, 185], ghost: [44, 68]
};
const Sfx = (function () {
  let ctx = null, master = null, noiseBuf = null, vol = 0.55;
  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { return false; }
    master = ctx.createGain();
    master.gain.value = vol * 0.9;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 1.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume();
  }
  function t0() { return ctx.currentTime; }
  function noise(dur, type, freq, q, gain, rate) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf; s.playbackRate.value = rate || 1;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ctx.createGain();
    const t = t0();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur + 0.02);
    return { f: f, g: g };
  }
  function tone(type, f0, f1, dur, gain, delay) {
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain();
    const t = t0() + (delay || 0);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  const api = {
    unlock: unlock,
    setVolume(v) { vol = clamp(v, 0, 1); if (master) master.gain.value = vol * 0.9; },
    shoot(kind) {
      if (!ctx) return;
      if (kind === 'shotgun') {
        const n = noise(0.34, 'lowpass', 1400, 0.8, 0.85, 0.7);
        n.f.frequency.exponentialRampToValueAtTime(180, t0() + 0.3);
        tone('square', 150, 50, 0.2, 0.25);
      } else if (kind === 'smg') {
        noise(0.09, 'bandpass', 2100, 1.2, 0.35, 1.1);
        tone('square', 320, 90, 0.07, 0.12);
      } else {
        noise(0.13, 'bandpass', 1700, 1.0, 0.45, 1.0);
        tone('square', 260, 70, 0.1, 0.16);
      }
    },
    hit() { if (ctx) noise(0.09, 'bandpass', 900, 2, 0.3, 1.3); },
    headshot() { if (ctx) { tone('triangle', 1200, 620, 0.11, 0.22); noise(0.12, 'bandpass', 2600, 2, 0.25, 1.2); } },
    hurt() { if (ctx) { tone('sawtooth', 200, 60, 0.28, 0.3); noise(0.2, 'lowpass', 700, 1, 0.25, 0.8); } },
    growl(type) {
      if (!ctx) return;
      const R = GROWL_RANGE[type] || GROWL_RANGE.walker;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const g = ctx.createGain();
      const t = t0(), dur = rnd(0.5, 0.9);
      o.frequency.setValueAtTime(rnd(R[0], R[1]), t);
      o.frequency.linearRampToValueAtTime(rnd(R[1] * 1.35, R[1] * 1.7), t + dur * 0.5);
      o.frequency.linearRampToValueAtTime(rnd(R[0] * 0.8, R[0] * 1.1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(f); f.connect(g); g.connect(master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    reload() {
      if (!ctx) return;
      noise(0.05, 'highpass', 2400, 1, 0.2, 1.4);
      setTimeout(() => { if (ctx) noise(0.06, 'highpass', 1600, 1, 0.22, 1.2); }, 180);
    },
    pickup() { if (ctx) { tone('sine', 620, 980, 0.14, 0.24); tone('sine', 940, 1320, 0.12, 0.14, 0.09); } },
    boom() {
      if (!ctx) return;
      const n = noise(0.7, 'lowpass', 900, 0.6, 0.9, 0.5);
      n.f.frequency.exponentialRampToValueAtTime(90, t0() + 0.6);
      tone('sine', 90, 30, 0.5, 0.4);
    },
    wave() { if (ctx) { tone('triangle', 330, 330, 0.16, 0.22); tone('triangle', 495, 495, 0.24, 0.2, 0.16); } },
    over() { if (ctx) { tone('sawtooth', 220, 40, 1.2, 0.3); tone('sine', 110, 35, 1.4, 0.2, 0.1); } },
    empty() { if (ctx) noise(0.05, 'highpass', 3200, 1, 0.18, 1.6); },
    flame() { if (ctx) noise(0.09, 'bandpass', 900, 0.7, 0.1, 0.6); },
    zap() { if (ctx) { tone('sawtooth', 1400, 220, 0.18, 0.2); noise(0.14, 'highpass', 2600, 1.5, 0.18, 1.4); } },
    slash() { if (ctx) noise(0.12, 'highpass', 1800, 0.9, 0.16, 1.8); },
    armorHit() { if (ctx) noise(0.1, 'bandpass', 2600, 2.5, 0.18, 1.2); },
    throwNade() { if (ctx) noise(0.14, 'bandpass', 700, 1.2, 0.16, 0.9); },
    jump() { if (ctx) tone('sine', 320, 520, 0.12, 0.12); },
    dash() { if (ctx) noise(0.18, 'bandpass', 1200, 1.1, 0.14, 1.5); },
    audio() { return ensure() ? { ctx: ctx, master: master } : null; },
    scream() {
      if (!ctx) return;
      tone('sawtooth', 700, 1500, 0.55, 0.16);
      noise(0.5, 'bandpass', 1800, 2.5, 0.12, 1.1);
    },
    spit() { if (ctx) noise(0.12, 'highpass', 2400, 1.2, 0.1, 1.6); },
    door() { if (ctx) { noise(0.22, 'lowpass', 420, 1.0, 0.16, 0.8); tone('square', 180, 90, 0.16, 0.08); } },
    slide() { if (ctx) { noise(0.45, 'bandpass', 900, 0.8, 0.14, 1.3); tone('sine', 260, 120, 0.25, 0.07); } },
    climb() { if (ctx) { noise(0.2, 'bandpass', 620, 1.1, 0.13, 1.0); tone('sine', 200, 340, 0.16, 0.08); } },
    levelUp() { if (ctx) { tone('triangle', 520, 780, 0.16, 0.14); setTimeout(() => tone('triangle', 780, 1040, 0.2, 0.13), 120); } },
    buy() { if (ctx) { tone('sine', 880, 660, 0.1, 0.12); } }
  };
  return api;
})();

/* ---------------- background music (procedural, changes with the wave) ---------------- */
const Music = (function () {
  let ctx = null, out = null, timer = null, step = 0, playing = false, level = 0, boss = false, iv = 460;
  const BASS = [0, 0, 3, 0, 5, 3, 0, -2];        // calm, early waves
  const BASS_MID = [0, 3, 5, 3, 7, 5, 3, 0];     // wave 5+
  const BASS_HOT = [0, 5, 7, 5, 10, 7, 5, 3];    // wave 10+
  const BASS_BOSS = [0, 1, 5, 1, 6, 5, 1, 0];    // boss waves
  function note(freq, dur, type, gain, when) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    o.connect(g); g.connect(out);
    o.start(when); o.stop(when + dur + 0.02);
  }
  function kick(when, gain) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.12);
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(0.0008, when + 0.16);
    o.connect(g); g.connect(out); o.start(when); o.stop(when + 0.18);
  }
  function tick() {
    if (!ctx || !playing) return;
    const now = ctx.currentTime + 0.02;
    const root = boss ? 49 : 55;
    const scale = boss ? BASS_BOSS : (level >= 10 ? BASS_HOT : level >= 5 ? BASS_MID : BASS);
    const semi = scale[step % scale.length];
    const f = root * Math.pow(2, semi / 12);
    const loud = boss ? 0.16 : 0.1 + Math.min(0.05, level * 0.006);
    note(f, 0.42, 'triangle', loud, now);
    if (step % 4 === 0) note(f * 2, 0.2, 'sine', 0.05, now);
    if (step % 8 === 4) note(f * 3, 0.5, 'sine', 0.035, now);
    if (boss || level >= 3) kick(now, boss ? 0.2 : 0.15);          // drums kick in from wave 3
    if (boss && step % 2 === 1) kick(now, 0.1);                    // double-time for the boss
    if (level >= 7 && step % 4 === 2) note(f * 4, 0.12, 'square', 0.03, now);
    if (level >= 12 && step % 2 === 0) note(f * 6, 0.08, 'triangle', 0.02, now);
    step++;
  }
  function speed() { return boss ? 290 : Math.max(300, 470 - Math.min(170, level * 18)); }
  function retime() { iv = speed(); if (timer) { clearInterval(timer); timer = setInterval(tick, iv); } }
  function start() {
    if (playing) return;
    const a = Sfx.audio();
    if (!a) return;
    ctx = a.ctx;
    out = ctx.createGain();
    out.gain.value = 0.55;
    out.connect(a.master);
    playing = true;
    step = 0;
    iv = speed();
    timer = setInterval(tick, iv);
  }
  function stop() {
    playing = false;
    if (timer) { clearInterval(timer); timer = null; }
  }
  function setLevel(n) { level = Math.max(0, n | 0); retime(); }
  function setBoss(b) { boss = !!b; retime(); }
  return { start: start, stop: stop, setLevel: setLevel, setBoss: setBoss,
    isPlaying: () => playing, level: () => level, tempo: () => iv, boss: () => boss };
})();

function announce(text) {
  if (!CFG.announcer) return;
  try {
    const S = window.speechSynthesis;
    if (!S) return;
    S.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ar-EG';
    u.rate = 1.0;
    u.pitch = 0.9;
    u.volume = clamp(CFG.vol, 0, 1);
    const v = S.getVoices().find((x) => (x.lang || '').toLowerCase().indexOf('ar') === 0);
    if (v) u.voice = v;
    S.speak(u);
  } catch (e) { }
}

/* ---------------- textures (procedural, no files) ---------------- */
function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}
function canvasTexture(size, draw, repeat) {
  const c = makeCanvas(size);
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}
const TEX = {};
function buildTextures() {
  TEX.asphalt = canvasTexture(256, (g, s) => {
    g.fillStyle = '#343a42'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5200; i++) {
      const v = 30 + Math.random() * 46;
      g.fillStyle = 'rgba(' + v + ',' + (v + 3) + ',' + (v + 7) + ',' + (0.15 + Math.random() * 0.5) + ')';
      g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.strokeStyle = 'rgba(12,14,17,.75)'; g.lineWidth = 1.4;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      let x = Math.random() * s, y = Math.random() * s;
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += rnd(-30, 30); y += rnd(-30, 30); g.lineTo(x, y); }
      g.stroke();
    }
  }, [10, 10]);

  TEX.concrete = canvasTexture(256, (g, s) => {
    g.fillStyle = '#5a6068'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const v = 70 + Math.random() * 50;
      g.fillStyle = 'rgba(' + v + ',' + (v + 2) + ',' + (v + 6) + ',' + (0.1 + Math.random() * 0.35) + ')';
      g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 4, 2 + Math.random() * 4);
    }
    g.strokeStyle = 'rgba(30,33,38,.5)'; g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      g.beginPath(); g.moveTo(0, Math.random() * s); g.lineTo(s, Math.random() * s); g.stroke();
    }
  }, [3, 3]);

  TEX.chain = (function () {
    const c = makeCanvas(128), g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(150,168,186,.85)'; g.lineWidth = 2.4;
    for (let i = -128; i < 256; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
      g.beginPath(); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 1.6);
    return t;
  })();

  TEX.blob = (function () {
    const c = makeCanvas(128), g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,.62)');
    grd.addColorStop(0.55, 'rgba(0,0,0,.32)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();

  TEX.glow = (function () {
    const c = makeCanvas(64), g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,230,170,.75)');
    grd.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
}

/* ---------------- shared geometry / material helpers ---------------- */
const GEO = {};
function buildGeometry() {
  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  GEO.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  GEO.sphere = new THREE.SphereGeometry(0.5, 12, 10);
  GEO.blob = new THREE.PlaneGeometry(1, 1);
}
function mat(color, opts) {
  return new THREE.MeshLambertMaterial(Object.assign({ color: color }, opts || {}));
}
function boxMesh(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(GEO.box, material);
  m.scale.set(w, h, d);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}
function blobShadow(size, y) {
  const m = new THREE.Mesh(GEO.blob, new THREE.MeshBasicMaterial({
    map: TEX.blob, transparent: true, depthWrite: false, opacity: 0.85
  }));
  m.rotation.x = -Math.PI / 2;
  m.scale.set(size, size, 1);
  m.position.y = y === undefined ? 0.02 : y;
  return m;
}

/* ============================================================
   WORLD
   ============================================================ */
const ARENA = 33;                 // playable half-size
const colliders = [];             // {x1,z1,x2,z2,h}
const barrels = [];
const doors = [];
const ENV = {
  hemi: null, moon: null, fill: null, lamps: [], rain: null,
  night: 1, target: 1, weather: 'clear', fogNear: 30, fogFar: 108, flash: 0, t: 0
};
const pickups = [];
let scene, camera, renderer, clock;

function addCollider(cx, cz, w, d, h) {
  // low props (crates, beds, the raised platform) can be climbed onto and stood on
  colliders.push({ x1: cx - w / 2, z1: cz - d / 2, x2: cx + w / 2, z2: cz + d / 2, h: h, top: h >= 0.35 && h <= 1.8 });
}
function solidBox(w, h, d, material, x, y, z, collide) {
  const m = boxMesh(w, h, d, material, x, y, z);
  scene.add(m);
  if (collide !== false) addCollider(x, z, w, d, h);
  return m;
}
// v27: the same climbable lane the street map has, so every map lets you practise climbing
function climbLane(M) {
  const wood = (M && M.wood) ? M.wood : mat(0x6b4f33);
  const crate = (x, z, sz) => {
    const m = solidBox(sz, sz, sz, wood, x, sz / 2, z, true);
    m.rotation.y = rnd(-0.35, 0.35);
    propShadow(x, z, sz * 1.5);
  };
  crate(1.7, 0.8, 0.75);
  crate(-2.4, 3.4, 0.9);
  crate(2.2, 6.0, 1.1);
  crate(0.2, 8.6, 1.25);
  solidBox(5.2, 0.75, 0.8, (M && M.sand) ? M.sand : mat(0x8a7a55), 0, 0.375, 12.5, true);
}

function propShadow(x, z, size) {
  const s = blobShadow(size, 0.025);
  s.position.set(x, 0.025, z);
  scene.add(s);
  return s;
}

let MAP_ID = 'city';

function buildHospital(M) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2 + 6, ARENA * 2 + 6), new THREE.MeshLambertMaterial({ color: 0x9aa6a2 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02;
  scene.add(floor);
  for (let i = -ARENA; i <= ARENA; i += 6) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2, 0.1), new THREE.MeshBasicMaterial({ color: 0x7d8a86 }));
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, i);
    scene.add(line);
  }
  const wallM = mat(0xb9c4c0), trimM = mat(0x5f7f78), bedM = mat(0xd8dedb), sheetM = mat(0x7fc7b6);
  const crossM = new THREE.MeshBasicMaterial({ color: 0xd8342c });
  const ward = (cx, cz, w, d) => {
    solidBox(w, 3.2, 0.4, wallM, cx, 1.6, cz - d / 2, true);
    solidBox(w, 3.2, 0.4, wallM, cx - w / 2, 1.6, cz, true);
    solidBox(w, 3.2, 0.4, wallM, cx + w / 2, 1.6, cz, true);
    solidBox(2.2, 3.2, 0.4, wallM, cx + w / 2 - 2.6, 1.6, cz - d / 2, true);
    for (let i = 0; i < 3; i++) {
      const bx = cx - w / 2 + 2.2 + i * 3.4, bz = cz + (i % 2 === 0 ? -1.2 : 1.4);
      solidBox(1.1, 0.55, 2.1, bedM, bx, 0.55, bz, true);
      boxMesh(1.0, 0.12, 1.9, sheetM, bx, 0.85, bz);
      boxMesh(0.7, 0.12, 0.45, mat(0xf2f6f4), bx, 0.95, bz - 0.75);
      propShadow(bx, bz, 2.2);
    }
    boxMesh(0.9, 0.24, 0.06, crossM, cx, 2.5, cz - d / 2 - 0.22);
    boxMesh(0.24, 0.9, 0.06, crossM, cx, 2.5, cz - d / 2 - 0.22);
    const l = new THREE.PointLight(0xd8fff2, 16, 18, 2);
    l.position.set(cx, 3.0, cz);
    scene.add(l);
    ENV.lamps.push(l);
    boxMesh(w * 0.7, 0.12, 0.5, mat(0xe8fffa), cx, 3.1, cz);
  };
  ward(-15, -12, 16, 12);
  ward(14, 10, 15, 12);
  ward(-4, 20, 14, 10);
  solidBox(7, 1.1, 1.2, trimM, 2, 0.55, -22, true);
  for (let i = 0; i < 5; i++) solidBox(0.7, 0.9, 0.7, bedM, -2 + i * 1.6, 0.45, -18, true);
  for (let i = 0; i < 4; i++) {
    const gx = -22 + i * 3.2, gz = 4 + (i % 2) * 3;
    solidBox(0.9, 0.75, 2.0, bedM, gx, 0.75, gz, true);
    propShadow(gx, gz, 2.0);
  }
  for (let i = 0; i < 6; i++) {
    const c = boxMesh(0.06, 2.6, 1.8, mat(0x7fa8b8), -25 + i * 9, 1.3, -4);
    scene.add(c);
  }
}

function buildMetro(M) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2 + 6, ARENA * 2 + 6), new THREE.MeshLambertMaterial({ color: 0x2c3036 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02;
  scene.add(floor);
  const platM = mat(0x585f66), railM = mat(0x8a9099), warnM = new THREE.MeshBasicMaterial({ color: 0xd8b53a });
  solidBox(16, 1.0, ARENA * 2, platM, -ARENA + 8, 0.5, 0, true);
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.5, ARENA * 2), warnM);
  warn.rotation.x = -Math.PI / 2; warn.position.set(-ARENA + 16.4, 1.02, 0);
  scene.add(warn);
  for (let k = 0; k < 2; k++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, ARENA * 2), railM);
    r.position.set(-ARENA + 20 + k * 2.6, 0.1, 0);
    scene.add(r);
  }
  for (let z = -ARENA; z < ARENA; z += 2.2) {
    boxMesh(4.2, 0.12, 0.4, mat(0x3a3f45), -ARENA + 21.3, 0.06, z);
  }
  for (let z = -ARENA + 6; z < ARENA; z += 9) {
    solidBox(1.2, 5.2, 1.2, mat(0x6b7078), 4, 2.6, z, true);
    propShadow(4, z, 3.0);
  }
  solidBox(4.6, 3.4, 20, mat(0x8b9199), -ARENA + 21.3, 1.7, 6, true);
  boxMesh(4.7, 0.9, 18, mat(0x1b2a33), -ARENA + 21.3, 2.4, 6);
  for (let i = 0; i < 4; i++) {
    const l = new THREE.PointLight(0xffe3a8, 12, 14, 2);
    l.position.set(-ARENA + 21.3, 2.6, -2 + i * 5);
    scene.add(l);
    ENV.lamps.push(l);
  }
  for (let i = 0; i < 5; i++) solidBox(0.8, 0.5, 2.4, mat(0x6b4f33), -ARENA + 4, 0.75, -20 + i * 9, true);
  for (let i = 0; i < 3; i++) solidBox(1.0, 1.7, 0.8, mat(0x3f4a52), -ARENA + 12, 1.35, -14 + i * 11, true);
  solidBox(2, 5.5, 6, mat(0x14171b), -ARENA + 21.3, 2.75, -ARENA + 1, true);
  solidBox(2, 5.5, 6, mat(0x14171b), -ARENA + 21.3, 2.75, ARENA - 1, true);
}

function addDoor(x, z, w) {
  const postM = mat(0x4a4e56), panelM = mat(0x6f8494), trimM = mat(0x8a9099);
  solidBox(0.55, 3.1, 0.7, postM, x - w / 2 - 0.28, 1.55, z, true);
  solidBox(0.55, 3.1, 0.7, postM, x + w / 2 + 0.28, 1.55, z, true);
  const header = boxMesh(w + 1.1, 0.4, 0.7, trimM, x, 3.3, z);
  scene.add(header);
  const panel = boxMesh(w, 2.75, 0.16, panelM, x, 1.38, z);
  scene.add(panel);
  const bars = boxMesh(w, 0.08, 0.2, trimM, x, 2.1, z);
  scene.add(bars);
  // doors start open: you close them yourself to hold a chokepoint
  const col = { x1: x - w / 2, z1: z - 0.14, x2: x + w / 2, z2: z + 0.14, h: 2.75, off: true, door: true };
  colliders.push(col);
  panel.position.y = 3.6;
  bars.position.y = 4.32;
  doors.push({ x: x, z: z, w: w, panel: panel, bars: bars, col: col, open: true, broken: false, hp: 160, maxHp: 160 });
  return doors[doors.length - 1];
}
function doorSetOpen(d, open) {
  if (d.broken) return;
  d.open = open;
  d.col.off = open;
  d.panel.position.y = open ? 3.6 : 1.38;
  d.bars.position.y = open ? 4.32 : 2.1;
  Sfx.door();
}
function nearestDoor(maxDist) {
  let best = null, bd = maxDist;
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    const dd = Math.hypot(d.x - player.pos.x, d.z - player.pos.z);
    if (dd < bd) { bd = dd; best = d; }
  }
  return best;
}
function toggleNearestDoor() {
  if (!player.alive || game.state !== 'playing') return;
  const d = nearestDoor(4.0);
  if (!d) { showToast('قرب من باب عشان تقفله'); return; }
  if (d.broken) { showToast('الباب ده اتكسر خلاص'); return; }
  doorSetOpen(d, !d.open);
  showToast(d.open ? 'الباب اتفتح' : 'الباب اتقفل');
}

/* ---------------- environment: day / night / weather ---------------- */
const SKIES = {
  night: { sky: 0x0a1220, hemiSky: 0x8fa9cc, hemiGround: 0x24282e, hemiI: 2.1, dirC: 0xbcd2f0, dirI: 2.2, fillI: 1.1, lampI: 34, night: 1 },
  dusk: { sky: 0x5c3a34, hemiSky: 0xd39a76, hemiGround: 0x2a2226, hemiI: 2.0, dirC: 0xffb070, dirI: 1.9, fillI: 0.9, lampI: 22, night: 0.55 },
  day: { sky: 0x9cc2e4, hemiSky: 0xcfe2f4, hemiGround: 0x4a4f57, hemiI: 3.0, dirC: 0xfff3d6, dirI: 2.8, fillI: 1.5, lampI: 0, night: 0 }
};
const WEATHER = {
  clear: { label: 'جو صافي', fogNear: 30, fogFar: 108, rain: 0 },
  rain: { label: 'مطر', fogNear: 18, fogFar: 78, rain: 1 },
  fog: { label: 'شبورة', fogNear: 8, fogFar: 46, rain: 0 },
  storm: { label: 'عاصفة', fogNear: 14, fogFar: 62, rain: 1.35 }
};
const RAIN_N = IS_MOBILE ? 420 : 900;
function makeRain() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(RAIN_N * 3);
  for (let i = 0; i < RAIN_N; i++) {
    pos[i * 3] = rnd(-26, 26);
    pos[i * 3 + 1] = rnd(0, 20);
    pos[i * 3 + 2] = rnd(-26, 26);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xa8c8e8, size: 0.1, transparent: true, opacity: 0.0, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
}
function setEnvironment(phaseName, weatherName) {
  const P = SKIES[phaseName] || SKIES.night;
  ENV.target = P.night;
  ENV.sky = P;
  ENV.weather = weatherName || 'clear';
  const W = WEATHER[ENV.weather];
  ENV.fogNear = W.fogNear; ENV.fogFar = W.fogFar;
  if (ENV.rain) {
    ENV.rain.material.opacity = ENV.weather === 'clear' ? 0 : 0.5;
    ENV.rain.scale.setScalar(ENV.weather === 'storm' ? 1.15 : 1);
  }
}
function updateEnvironment(dt) {
  ENV.t += dt;
  const k = Math.min(1, dt * 1.6);
  ENV.night = lerp(ENV.night, ENV.target, k);
  const P = SKIES.night;
  const D = SKIES.day;
  // blend between the night palette and the current target palette
  const mix = ENV.night;
  const c1 = new THREE.Color(D.sky), c2 = new THREE.Color(P.sky);
  const sky = c1.lerp(c2, mix);
  if (scene.background && scene.background.setHex) scene.background.copy(sky);
  if (scene.fog) {
    scene.fog.color.copy(sky);
    scene.fog.near = lerp(scene.fog.near, ENV.fogNear, k);
    scene.fog.far = lerp(scene.fog.far, ENV.fogFar, k);
  }
  if (ENV.hemi) {
    ENV.hemi.intensity = lerp(ENV.hemi.intensity, lerp(D.hemiI, P.hemiI, mix) + (ENV.sky && ENV.sky === SKIES.dusk ? 0 : 0), k);
    ENV.hemi.color.lerpColors(new THREE.Color(D.hemiSky), new THREE.Color(P.hemiSky), mix);
  }
  if (ENV.moon) {
    ENV.moon.intensity = lerp(ENV.moon.intensity, lerp(D.dirI, P.dirI, mix), k);
    ENV.moon.color.lerpColors(new THREE.Color(D.dirC), new THREE.Color(P.dirC), mix);
  }
  if (ENV.fill) ENV.fill.intensity = lerp(ENV.fill.intensity, lerp(D.fillI, P.fillI, mix), k);
  for (let i = 0; i < ENV.lamps.length; i++) {
    ENV.lamps[i].intensity = lerp(ENV.lamps[i].intensity, 34 * mix, k);
  }
  // lightning in a storm
  if (ENV.weather === 'storm') {
    if (Math.random() < dt * 0.12) ENV.flash = 1;
  }
  if (ENV.flash > 0) {
    ENV.flash = Math.max(0, ENV.flash - dt * 3.2);
    if (ENV.hemi) ENV.hemi.intensity += ENV.flash * 3.2;
  }
  // rain follows the player
  if (ENV.rain && ENV.rain.material.opacity > 0.01) {
    const pos = ENV.rain.geometry.attributes.position;
    const arr = pos.array;
    const fall = (ENV.weather === 'storm' ? 30 : 22) * dt;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= fall;
      if (arr[i + 1] < 0) { arr[i + 1] = 20; arr[i] = rnd(-26, 26); arr[i + 2] = rnd(-26, 26); }
    }
    pos.needsUpdate = true;
    ENV.rain.position.set(player.pos.x, 0, player.pos.z);
  }
}

let worldGroup = null;
function rebuildWorld() {
  // drop the old map completely (meshes, colliders, doors, barrels, lamps)
  if (worldGroup) {
    scene.remove(worldGroup);
    worldGroup.traverse((o) => {
      if (o.geometry && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) { } }
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => { if (m && m.dispose) { try { m.dispose(); } catch (e) { } } });
      }
    });
  }
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  colliders.length = 0;
  barrels.length = 0;
  doors.length = 0;
  ENV.lamps.length = 0;
  const realScene = scene;
  scene = worldGroup;            // every builder adds into the group
  try { buildWorld(); } finally { scene = realScene; }
  // the player may be standing where a wall is now (init builds the world before the player mesh)
  if (player && player.pos && player.pos.set) player.pos.set(0, 0, 0);
  if (player) { player.y = 0; player.vy = 0; player.grounded = true; }
  if (player && player.group) player.group.position.set(0, 0, 0);
  worldLights = [];
  scene.traverse((o) => { if (o.isPointLight) worldLights.push(o); });
  return worldGroup;
}

function buildWorld() {
  MAP_ID = (CFG.map && MAPS[CFG.map]) ? CFG.map : 'city';
  const M = {
    asphalt: new THREE.MeshLambertMaterial({ map: TEX.asphalt }),
    concrete: new THREE.MeshLambertMaterial({ map: TEX.concrete }),
    wall: new THREE.MeshLambertMaterial({ color: 0x6b6f77 }),
    wallDark: new THREE.MeshLambertMaterial({ color: 0x4a4e56 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x8a9099 }),
    darkMetal: new THREE.MeshLambertMaterial({ color: 0x3a3f47 }),
    rust: new THREE.MeshLambertMaterial({ color: 0x8a4b32 }),
    red: new THREE.MeshLambertMaterial({ color: 0xa8322c }),
    wood: new THREE.MeshLambertMaterial({ color: 0x6b4f33 }),
    glass: new THREE.MeshLambertMaterial({ color: 0x1b2a33 }),
    sand: new THREE.MeshLambertMaterial({ color: 0x8a7a55 }),
    tire: new THREE.MeshLambertMaterial({ color: 0x1a1c20 }),
    chain: new THREE.MeshBasicMaterial({ map: TEX.chain, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, opacity: 0.85 })
  };

  /* ---- ground ---- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2 + 20, ARENA * 2 + 20), M.asphalt);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = false;
  scene.add(ground);

  // street strip (lighter, with painted centre line)
  const street = new THREE.Mesh(new THREE.PlaneGeometry(13, ARENA * 2), new THREE.MeshLambertMaterial({ color: 0x3d444c }));
  street.rotation.x = -Math.PI / 2; street.position.y = 0.012;
  scene.add(street);
  for (let z = -ARENA + 3; z < ARENA; z += 7) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 3.2), new THREE.MeshBasicMaterial({ color: 0x9a9070 }));
    dash.rotation.x = -Math.PI / 2; dash.position.set(0, 0.02, z);
    scene.add(dash);
  }
  // sidewalks
  [-7.4, 7.4].forEach((x) => {
    const sw = solidBox(1.5, 0.22, ARENA * 2, M.concrete, x, 0.11, 0, false);
    sw.material = M.concrete;
  });

  /* ---- perimeter fence ---- */
  const fenceH = 3.2;
  for (let s = 0; s < 4; s++) {
    const horiz = s < 2;
    const sign = s % 2 === 0 ? 1 : -1;
    const len = ARENA * 2;
    const px = horiz ? 0 : sign * ARENA;
    const pz = horiz ? sign * ARENA : 0;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, fenceH), M.chain);
    panel.position.set(px, fenceH / 2, pz);
    if (!horiz) panel.rotation.y = Math.PI / 2;
    scene.add(panel);
    addCollider(px, pz, horiz ? len : 0.5, horiz ? 0.5 : len, fenceH);
    for (let i = -ARENA; i <= ARENA; i += 6) {
      const post = boxMesh(0.22, fenceH + 0.3, 0.22, M.darkMetal,
        horiz ? i : px, (fenceH + 0.3) / 2, horiz ? pz : i);
      scene.add(post);
    }
  }

  if (MAP_ID === 'city') {
  /* ---- house (ruined, open roof) ---- */
  (function house() {
    const cx = -17, cz = -15, w = 15, d = 12, h = 3.6, t = 0.45;
    solidBox(w, h, t, M.wall, cx, h / 2, cz - d / 2);
    solidBox(w, h, t, M.wall, cx, h / 2, cz + d / 2 - 0.1);
    solidBox(t, h, d, M.wall, cx - w / 2, h / 2, cz);
    solidBox(t, h, d, M.wall, cx + w / 2, h / 2, cz);
    // door gap on the +z wall: punch by adding two segments instead
    // (the +z wall above is full width; carve a doorway with a dark recess)
    const door = boxMesh(3.2, 2.6, 0.5, new THREE.MeshBasicMaterial({ color: 0x05070a }), cx, 1.3, cz + d / 2 - 0.08);
    scene.add(door);
    // interior rubble + a table
    propShadow(cx, cz, 16);
    solidBox(2.4, 0.9, 1.2, M.wood, cx - 2, 0.45, cz - 1, true);
    const rubble = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.2), M.wallDark);
    rubble.position.set(cx + 3.4, 0.25, cz + 1.6); rubble.rotation.y = 0.6;
    scene.add(rubble);
    addCollider(cx + 3.4, cz + 1.6, 1.6, 1.2, 0.5);
    // broken window frames
    [-4, 4].forEach((ox) => {
      const frame = boxMesh(2.2, 1.5, 0.12, M.glass, cx + ox, 2.1, cz - d / 2 + 0.3);
      scene.add(frame);
    });
  })();

  /* ---- gas station ---- */
  (function station() {
    const cx = 17, cz = 13;
    // shop
    const sw = 11, sd = 8, sh = 3.4;
    solidBox(sw, sh, 0.45, M.wall, cx, sh / 2, cz - sd / 2);
    solidBox(0.45, sh, sd, M.wall, cx - sw / 2, sh / 2, cz);
    solidBox(0.45, sh, sd, M.wall, cx + sw / 2, sh / 2, cz);
    // front wall with big opening
    solidBox(sw * 0.34, sh, 0.45, M.wall, cx - sw * 0.33, sh / 2, cz + sd / 2);
    solidBox(sw * 0.34, sh, 0.45, M.wall, cx + sw * 0.33, sh / 2, cz + sd / 2);
    solidBox(sw, 0.9, 0.45, M.wall, cx, sh - 0.45, cz + sd / 2);
    propShadow(cx, cz, 14);
    // canopy
    const canopyY = 4.3;
    const canopy = boxMesh(13, 0.35, 9, M.metal, cx - 13, canopyY, cz + 1.5);
    scene.add(canopy);
    const strip = boxMesh(12.6, 0.12, 0.5, new THREE.MeshBasicMaterial({ color: 0xd8f5e0 }), cx - 13, canopyY - 0.22, cz + 1.5);
    scene.add(strip);
    [[-6, -3], [6, -3], [-6, 6], [6, 6]].forEach((p) => {
      const px = cx - 13 + p[0], pz = cz + 1.5 + p[1];
      const pil = new THREE.Mesh(GEO.cyl, M.metal);
      pil.scale.set(0.34, canopyY, 0.34);
      pil.position.set(px, canopyY / 2, pz);
      scene.add(pil);
      addCollider(px, pz, 0.7, 0.7, canopyY);
    });
    // pumps
    [[-16, 14.5], [-10, 14.5]].forEach((p) => {
      const base = solidBox(1.5, 1.1, 1.1, M.darkMetal, p[0], 0.55, p[1]);
      const top = solidBox(1.3, 1.5, 0.9, M.red, p[0], 1.85, p[1]);
      propShadow(p[0], p[1], 3);
    });
    // canopy light
    const cl = new THREE.PointLight(0xdcffe6, 30, 26, 2);
    cl.position.set(cx - 13, canopyY - 0.6, cz + 1.5);
    scene.add(cl);
  })();

  /* ---- wrecked cars ---- */
  function car(x, z, rotY, color) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshLambertMaterial({ color: color });
    const body = boxMesh(2.1, 0.85, 4.4, bodyMat, 0, 0.72, 0);
    const cabin = boxMesh(1.9, 0.8, 2.2, bodyMat, 0, 1.45, -0.2);
    const glassF = boxMesh(1.75, 0.62, 0.1, M.glass, 0, 1.45, 0.92);
    const glassB = boxMesh(1.75, 0.62, 0.1, M.glass, 0, 1.45, -1.32);
    g.add(body, cabin, glassF, glassB);
    [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.5], [0.95, -1.5]].forEach((p) => {
      const wheel = new THREE.Mesh(GEO.cyl, M.tire);
      wheel.scale.set(0.62, 0.34, 0.62);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(p[0], 0.35, p[1]);
      g.add(wheel);
    });
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);
    const shadow = blobShadow(5.2, 0.03);
    shadow.position.set(x, 0.03, z);
    shadow.rotation.z = rotY;
    scene.add(shadow);
    addCollider(x, z, Math.abs(Math.cos(rotY)) * 2.2 + Math.abs(Math.sin(rotY)) * 4.4,
      Math.abs(Math.cos(rotY)) * 4.4 + Math.abs(Math.sin(rotY)) * 2.2, 1.9);
    return g;
  }
  car(-2.4, 16, 0.06, 0x3d5a6c);
  car(4.2, -7, Math.PI + 0.2, 0x6b2f2f);
  car(-21, 2.5, 1.45, 0x4a4a52);

  /* ---- crates & cover ---- */
  function crate(x, z, s, y) {
    const m = solidBox(s, s, s, M.wood, x, (y || 0) + s / 2, z);
    m.rotation.y = rnd(-0.4, 0.4);
    return m;
  }
  crate(-10.5, 9, 1.3); crate(-9.1, 10.1, 1.1); crate(-10.9, 10.4, 1.0, 1.3);
  crate(12.5, -14.5, 1.4); crate(13.9, -13.4, 1.1); crate(11.4, -13.9, 1.2, 1.4);
  crate(-6, -20, 1.2); crate(-24, -6, 1.3); crate(24, -2, 1.2); crate(22, 22, 1.35);
  crate(-2, 26, 1.1); crate(9, 24, 1.2);
  // v26: a clear climb lane straight ahead of the spawn, so the climb move is easy to find
  crate(1.7, 0.8, 0.75);       // low box a few steps ahead
  crate(-2.4, 3.4, 0.9);
  crate(2.2, 6.0, 1.1);
  crate(0.2, 8.6, 1.25);

  // sandbag walls
  function sandbags(x, z, rotY) {
    for (let i = 0; i < 5; i++) {
      for (let r = 0; r < 2; r++) {
        const b = boxMesh(1.1, 0.36, 0.62, M.sand, 0, 0.18 + r * 0.34, 0);
        b.position.set(x + Math.cos(rotY) * (i * 1.05 - 2.1), 0.18 + r * 0.34, z + Math.sin(rotY) * (i * 1.05 - 2.1));
        b.rotation.y = rotY + rnd(-0.08, 0.08);
        scene.add(b);
      }
    }
    addCollider(x, z, Math.abs(Math.cos(rotY)) * 5.4 + 0.8, Math.abs(Math.sin(rotY)) * 5.4 + 0.8, 0.75);
    propShadow(x, z, 7);
  }
  sandbags(-6.6, -3, 0);
  sandbags(0, 12.5, 0);        // low wall across the street: climb over it
  sandbags(7.6, 20, 0);
  sandbags(-13, 22, Math.PI / 2);

  /* ---- warehouse with a ramp up to the roof (high ground) ---- */
  (function warehouse() {
    const wx = 17, wz = -17, ww = 12, wd = 10, wh = 3.4;
    solidBox(ww, wh, wd, M.wallDark, wx, wh / 2, wz, true);
    // roof slab you can stand on
    const roof = boxMesh(ww + 0.8, 0.3, wd + 0.8, M.concrete, wx, wh + 0.15, wz);
    scene.add(roof);
    colliders.push({ x1: wx - ww / 2 - 0.4, z1: wz - wd / 2 - 0.4, x2: wx + ww / 2 + 0.4, z2: wz + wd / 2 + 0.4, h: wh + 0.3, ramp: wh + 0.3, noPush: true });
    // low parapet
    const parM = M.wall;
    boxMesh(ww + 0.8, 0.9, 0.25, parM, wx, wh + 0.75, wz - wd / 2 - 0.3);
    boxMesh(ww + 0.8, 0.9, 0.25, parM, wx, wh + 0.75, wz + wd / 2 + 0.3);
    boxMesh(0.25, 0.9, wd + 0.8, parM, wx + ww / 2 + 0.3, wh + 0.75, wz);
    // a crate up top for cover
    solidBox(1.2, 1.0, 1.2, M.wood, wx - 3.5, wh + 0.8, wz + 2.4, false);
    colliders.push({ x1: wx - 4.1, z1: wz + 1.8, x2: wx - 2.9, z2: wz + 3.0, h: wh + 1.3, ramp: wh + 1.3, noPush: true });
    // ramp: 9 steps climbing the west side
    const steps = 9, sh = (wh + 0.3) / steps, sd = 0.85;
    for (let i = 0; i < steps; i++) {
      const sy = sh * (i + 1);
      const sx = wx - ww / 2 - 0.4 - (steps - i) * sd;
      boxMesh(sd + 0.05, sy, 2.6, M.concrete, sx, sy / 2, wz);
      colliders.push({ x1: sx - sd / 2, z1: wz - 1.3, x2: sx + sd / 2, z2: wz + 1.3, h: sy, ramp: sy, noPush: true });
    }
    // handrail + a light on the roof
    const railM = M.metal;
    boxMesh(steps * sd, 0.08, 0.08, railM, wx - ww / 2 - 0.4 - (steps * sd) / 2, wh * 0.6, wz + 1.35);
    const rl = new THREE.PointLight(0xffd8a8, 14, 16, 2);
    rl.position.set(wx, wh + 2.2, wz);
    scene.add(rl);
    ENV.lamps.push(rl);
    propShadow(wx, wz, 9);
  })();
  }
  if (MAP_ID === 'hospital') buildHospital(M);
  if (MAP_ID === 'metro') buildMetro(M);
  if (MAP_ID !== 'city') climbLane(M);   // v27: climbables in every map

  /* ---- explosive barrels ---- */
  function barrel(x, z, explosive, burning) {
    const m = new THREE.Mesh(GEO.cyl, explosive ? M.red : M.metal);
    m.scale.set(1.05, 1.25, 1.05);
    m.position.set(x, 0.62, z);
    scene.add(m);
    const rim = new THREE.Mesh(GEO.cyl, M.darkMetal);
    rim.scale.set(1.1, 0.12, 1.1); rim.position.set(x, 1.2, z);
    scene.add(rim);
    propShadow(x, z, 2.4);
    addCollider(x, z, 1.1, 1.1, 1.3);
    barrels.push({ x: x, z: z, mesh: m, alive: true, explosive: !!explosive, burning: !!burning, burnT: Math.random() * 0.4 });
  }
  barrel(8.6, 3.2, true); barrel(9.9, 4.1, true); barrel(-13.2, -5.5, true);
  barrel(15.6, 24.5, true); barrel(-4.5, -24, true); barrel(26, 8, true);
  barrel(-26, 12, false); barrel(-27, 13.4, false);
  // burning barrels: they keep a fire going and hurt anything that walks into it
  barrel(-6.5, -16.5, true, true); barrel(18.5, -8.5, true, true);
  barrel(3.5, 20.5, true, true); barrel(-20.5, 3.5, true, true);

  /* ---- doorways with doors you can close ---- */
  addDoor(0, -13, 4.2);
  addDoor(-14.5, 8.5, 4.2);
  addDoor(14.5, -2.5, 4.2);

  /* ---- street lights ---- */
  const lampPositions = [[-8.6, -12], [8.6, 6], [-8.6, 18], [8.6, -20]];
  lampPositions.forEach((p, i) => {
    const pole = new THREE.Mesh(GEO.cyl, M.darkMetal);
    pole.scale.set(0.26, 6.4, 0.26);
    pole.position.set(p[0], 3.2, p[1]);
    scene.add(pole);
    const arm = boxMesh(1.6, 0.14, 0.14, M.darkMetal, p[0] + (p[0] > 0 ? -0.8 : 0.8), 6.3, p[1]);
    scene.add(arm);
    const bulbX = p[0] + (p[0] > 0 ? -1.5 : 1.5);
    const bulb = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: 0xffe0a8 }));
    bulb.scale.setScalar(0.42); bulb.position.set(bulbX, 6.15, p[1]);
    scene.add(bulb);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75 }));
    sprite.scale.set(4.5, 4.5, 1); sprite.position.copy(bulb.position);
    scene.add(sprite);
    addCollider(p[0], p[1], 0.5, 0.5, 6.4);
    if (i < 2) {
      const l = new THREE.PointLight(0xffc879, 34, 30, 2);
      l.position.set(bulbX, 6, p[1]);
      scene.add(l);
      ENV.lamps.push(l);
    }
  });

  /* ---- debris ---- */
  const debrisMat = new THREE.MeshLambertMaterial({ color: 0x50555c });
  for (let i = 0; i < 46; i++) {
    const s = rnd(0.15, 0.55);
    const d = new THREE.Mesh(GEO.box, debrisMat);
    d.scale.set(s, s * rnd(0.3, 0.9), s * rnd(0.7, 1.4));
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * (ARENA - 2);
    d.position.set(Math.cos(a) * r, d.scale.y / 2, Math.sin(a) * r);
    d.rotation.y = Math.random() * TAU;
    scene.add(d);
  }

  /* ---- sky: stars + moon ---- */
  const starGeo = new THREE.BufferGeometry();
  const starCount = 420, pos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * TAU, e = rnd(0.08, 1.4), r = 240;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r + 10;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe2ff, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false })));

  const moon = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: 0xdfe9ff }));
  moon.scale.setScalar(16);
  moon.position.set(-90, 110, -170);
  scene.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, color: 0xbfd8ff }));
  moonGlow.scale.set(70, 70, 1); moonGlow.position.copy(moon.position);
  scene.add(moonGlow);
}

/* ============================================================
   CHARACTERS
   ============================================================ */
const SKIN = [0xb98d6b, 0xa87b58, 0x8f6a4c, 0xc79a76];
const CLOTH = [0x3c4a3a, 0x4a3f35, 0x2f3a45, 0x5a4a3a];

function limb(w, h, d, material, x, y, z) {
  const g = new THREE.Group();
  const m = boxMesh(w, h, d, material, 0, -h / 2, 0);
  g.add(m);
  g.position.set(x, y, z);
  return g;
}

const player = {
  group: null, pos: new THREE.Vector3(0, 0, 8), yaw: 0, radius: 0.42,
  hp: 100, maxHp: 100, armor: 0, maxArmor: 100, grenades: 3, maxGrenades: 6, alive: true, invuln: 0,
  stamina: 100, maxStamina: 100, y: 0, vy: 0, grounded: true, dashT: 0, dashCd: 0, dmgMul: 1, reloadMul: 1,
  slideT: 0, slideCd: 0, slideDir: { x: 0, z: 1 }, slideDrop: 0, jumpMul: 1, slideMul: 1,
  mantleT: 0, mantleCd: 0, mantleDur: 0.34, mantleFrom: null, mantleTo: null,
  walkPhase: 0, bob: 0, recoilT: 0,
  weapon: 0, unlocked: [true, false, false, false, false, false, false, false],
  speedWalk: 4.1, speedRun: 6.3
};

function buildPlayerMesh() {
  const g = new THREE.Group();
  const skin = mat(0xc79a76);
  const shirt = mat(0x2f4a35);
  const vest = mat(0x39403a);
  const pants = mat(0x2a3038);
  const boots = mat(0x1a1d21);
  const helmet = mat(0x39462f);

  const legL = limb(0.24, 0.86, 0.26, pants, -0.16, 0.9, 0);
  const legR = limb(0.24, 0.86, 0.26, pants, 0.16, 0.9, 0);
  const bootL = boxMesh(0.26, 0.16, 0.4, boots, 0, -0.84, 0.05); legL.add(bootL);
  const bootR = boxMesh(0.26, 0.16, 0.4, boots, 0, -0.84, 0.05); legR.add(bootR);

  const torso = boxMesh(0.62, 0.78, 0.38, shirt, 0, 1.3, 0);
  const vestM = boxMesh(0.68, 0.5, 0.44, vest, 0, 1.34, 0);
  const belt = boxMesh(0.64, 0.1, 0.4, boots, 0, 0.94, 0);
  const head = boxMesh(0.32, 0.34, 0.32, skin, 0, 1.86, 0);
  const helm = boxMesh(0.4, 0.2, 0.42, helmet, 0, 2.02, -0.01);
  const visor = boxMesh(0.34, 0.08, 0.06, mat(0x101418), 0, 1.92, 0.17);

  const armL = limb(0.17, 0.62, 0.19, shirt, -0.39, 1.58, 0);
  const armR = limb(0.17, 0.62, 0.19, shirt, 0.39, 1.58, 0);
  const handL = boxMesh(0.18, 0.16, 0.2, skin, 0, -0.66, 0); armL.add(handL);
  const handR = boxMesh(0.18, 0.16, 0.2, skin, 0, -0.66, 0); armR.add(handR);

  const shadow = blobShadow(1.5, 0.03);
  shadow.position.y = 0.03;

  g.add(legL, legR, torso, vestM, belt, head, helm, visor, armL, armR, shadow);
  g.position.copy(player.pos);
  scene.add(g);

  player.group = g;
  player.parts = { legL: legL, legR: legR, armL: armL, armR: armR, head: head, torso: torso, shadow: shadow };

  // weapon models, attached to the right hand
  player.gunMount = new THREE.Group();
  player.gunMount.position.set(0, -0.62, 0.1);
  armR.add(player.gunMount);

  const gunDark = mat(0x22262b);
  const gunMid = mat(0x3b4249);
  const gunWood = mat(0x5b4229);

  const pistol = new THREE.Group();
  pistol.add(boxMesh(0.1, 0.13, 0.42, gunDark, 0, 0.02, 0.12));
  pistol.add(boxMesh(0.09, 0.2, 0.12, gunMid, 0, -0.1, -0.02));
  pistol.add(boxMesh(0.06, 0.05, 0.1, gunMid, 0, 0.1, 0.0));

  const smg = new THREE.Group();
  smg.add(boxMesh(0.11, 0.16, 0.68, gunDark, 0, 0.02, 0.16));
  smg.add(boxMesh(0.09, 0.3, 0.12, gunMid, 0, -0.16, 0.12));
  smg.add(boxMesh(0.07, 0.07, 0.34, gunMid, 0, 0.12, 0.3));
  smg.add(boxMesh(0.08, 0.18, 0.1, gunWood, 0, -0.08, -0.18));

  const shotgun = new THREE.Group();
  shotgun.add(boxMesh(0.12, 0.14, 0.94, gunDark, 0, 0.02, 0.24));
  shotgun.add(boxMesh(0.1, 0.1, 0.5, gunWood, 0, -0.06, 0.3));
  shotgun.add(boxMesh(0.1, 0.22, 0.14, gunWood, 0, -0.12, -0.2));

  const taserM = new THREE.Group();
  taserM.add(boxMesh(0.1, 0.12, 0.22, gunMid, 0, 0, 0.06));
  taserM.add(boxMesh(0.05, 0.05, 0.16, mat(0xd8c23a), 0, 0.02, 0.24));
  const sniperM = new THREE.Group();
  sniperM.add(boxMesh(0.09, 0.12, 0.95, gunDark, 0, 0.02, 0.3));
  sniperM.add(boxMesh(0.06, 0.06, 0.3, gunMid, 0, 0.12, 0.16));
  const flamerM = new THREE.Group();
  flamerM.add(boxMesh(0.16, 0.2, 0.26, mat(0x6a3a2a), 0, 0.02, 0.06));
  flamerM.add(boxMesh(0.07, 0.07, 0.44, gunDark, 0, 0.02, 0.4));
  const heavyM = new THREE.Group();
  heavyM.add(boxMesh(0.14, 0.16, 0.62, gunDark, 0, 0.02, 0.2));
  heavyM.add(boxMesh(0.16, 0.16, 0.14, gunMid, 0, -0.06, 0.02));
  const knifeM = new THREE.Group();
  knifeM.add(boxMesh(0.05, 0.05, 0.14, gunWood, 0, 0, 0.04));
  knifeM.add(boxMesh(0.02, 0.07, 0.3, mat(0xc8ced6), 0, 0.02, 0.24));
  player.gunModels = [pistol, smg, shotgun, taserM, sniperM, flamerM, heavyM, knifeM];
  player.gunModels.forEach((m) => { m.visible = false; player.gunMount.add(m); });
  player.gunModels[0].visible = true;
}

/* ---------------- first-person viewmodel ---------------- */
let viewmodel = null;
const VM_MUZZLE = [[0, 0.02, -0.3], [0, 0.045, -0.52], [0, 0.015, -0.63],
  [0, 0.03, -0.36], [0.02, 0.02, -0.78], [0.01, 0.01, -0.62], [0.02, 0.02, -0.55], [0, 0.0, -0.42]];

function buildViewmodel() {
  const g = new THREE.Group();
  const dark = mat(0x2b3036);
  const mid = mat(0x4a535c);
  const wood = mat(0x6a4d30);
  const skin = mat(0xc79a76);
  const sleeve = mat(0x2f4a35);
  const B = (w, h, d, m, x, y, z) => boxMesh(w, h, d, m, x, y, z);

  function gunModel(parts) {
    const gg = new THREE.Group();
    parts.forEach((q) => gg.add(q));
    g.add(gg);
    return gg;
  }

  const pistol = gunModel([
    B(0.055, 0.075, 0.34, dark, 0, 0.01, -0.13),      // slide
    B(0.05, 0.045, 0.3, mid, 0, -0.045, -0.12),       // frame
    B(0.058, 0.17, 0.075, mid, 0, -0.13, 0.03),       // grip
    B(0.03, 0.03, 0.06, dark, 0, 0.055, -0.26)        // muzzle block
  ]);
  const smg = gunModel([
    B(0.06, 0.1, 0.46, dark, 0, 0, -0.18),            // receiver
    B(0.05, 0.19, 0.07, mid, 0, -0.13, -0.09),        // magazine
    B(0.045, 0.05, 0.22, mid, 0, 0.045, -0.4),        // barrel shroud
    B(0.055, 0.14, 0.07, mid, 0, -0.11, 0.06),        // grip
    B(0.05, 0.06, 0.2, wood, 0, 0.02, 0.14)           // stock
  ]);
  const shotgun = gunModel([
    B(0.055, 0.07, 0.66, dark, 0, 0.015, -0.3),       // barrel
    B(0.06, 0.06, 0.26, wood, 0, -0.04, -0.26),       // pump
    B(0.055, 0.1, 0.18, wood, 0, -0.02, 0.13),        // stock
    B(0.05, 0.13, 0.07, mid, 0, -0.11, 0.02)          // grip
  ]);

  const taser = gunModel([
    B(0.07, 0.09, 0.2, mid, 0, 0.01, -0.08),
    B(0.04, 0.05, 0.12, mat(0xd8c23a), 0, 0.02, -0.24),
    B(0.055, 0.14, 0.07, dark, 0, -0.1, 0.02)
  ]);
  const sniper = gunModel([
    B(0.045, 0.05, 0.72, dark, 0, 0.01, -0.26),
    B(0.05, 0.05, 0.22, mat(0x1b1f24), 0, 0.07, -0.08),
    B(0.06, 0.11, 0.2, wood, 0, -0.02, 0.2),
    B(0.05, 0.13, 0.07, mid, 0, -0.1, 0.02),
    B(0.06, 0.06, 0.1, mid, 0, 0.0, -0.5)
  ]);
  const flamer = gunModel([
    B(0.1, 0.13, 0.2, mat(0x5a3020), 0, -0.02, 0.05),
    B(0.05, 0.05, 0.44, dark, 0, 0.02, -0.34),
    B(0.045, 0.045, 0.06, mat(0xe2702a), 0, 0.02, -0.55),
    B(0.055, 0.14, 0.07, mid, 0, -0.11, 0.06)
  ]);
  const heavy = gunModel([
    B(0.11, 0.13, 0.6, dark, 0, 0.01, -0.22),
    B(0.14, 0.14, 0.12, mid, 0, -0.07, -0.02),
    B(0.05, 0.05, 0.24, mid, 0, 0.02, -0.5),
    B(0.055, 0.14, 0.07, mid, 0, -0.11, 0.08)
  ]);
  const knife = gunModel([
    B(0.04, 0.04, 0.13, wood, 0, 0.0, -0.05),
    B(0.014, 0.055, 0.28, mat(0xc8ced6), 0, 0.01, -0.25),
    B(0.05, 0.02, 0.03, mid, 0, 0.0, -0.11)
  ]);

  // gripping hand + forearm (kept low so it runs off the bottom of the frame)
  g.add(B(0.085, 0.11, 0.1, skin, 0.0, -0.1, 0.03));
  g.add(B(0.09, 0.09, 0.26, sleeve, 0.025, -0.18, 0.22));
  // support hand under the barrel
  g.add(B(0.08, 0.075, 0.1, skin, -0.005, -0.095, -0.2));

  const muzzle = new THREE.Object3D();
  g.add(muzzle);

  g.scale.setScalar(0.55);
  g.position.set(0.15, -0.16, -0.5);
  g.rotation.set(0.02, -0.13, 0.01);
  camera.add(g);

  const vmLight = new THREE.PointLight(0xfff0d6, 1.35, 2.2, 2);
  vmLight.position.set(0.12, 0.18, 0.1);
  camera.add(vmLight);

  viewmodel = { group: g, guns: [pistol, smg, shotgun, taser, sniper, flamer, heavy, knife], muzzle: muzzle, lookX: 0, lookY: 0, kick: 0 };
  viewmodel.guns.forEach((m, i) => { m.visible = i === 0; });
  muzzle.position.set(VM_MUZZLE[0][0], VM_MUZZLE[0][1], VM_MUZZLE[0][2]);
}

function updateSlideFx(dt) {
  const p = player;
  // third-person body: crouch forward while sliding
  if (p.group) {
    const k = p.slideDrop || 0;
    p.group.rotation.x = k * 0.55;
    p.group.position.y = p.y + (k > 0.02 ? -0.32 * k : 0);
  }
  if (p.slideT > 0 && Math.random() < dt * 30) {
    particles.spawn(p.pos.x + rnd(-0.3, 0.3), 0.12, p.pos.z + rnd(-0.3, 0.3),
      rnd(-0.6, 0.6), rnd(0.3, 1.1), rnd(-0.6, 0.6),
      { r: 0.62, g: 0.6, b: 0.58 }, 0.14, 0.5, 2.2);
  }
}

function updateViewmodel(dt) {
  if (!viewmodel) return;
  const vm = viewmodel;
  const decay = Math.max(0, 1 - dt * 9);
  vm.lookX *= decay; vm.lookY *= decay;
  vm.kick = Math.max(0, vm.kick - dt * 1.1);
  const moving = Math.min(1, Math.hypot(input.move.x, input.move.y));
  const ph = player.walkPhase;
  const bobX = Math.sin(ph) * 0.014 * moving;
  const bobY = Math.abs(Math.cos(ph)) * 0.012 * moving;
  const rl = (game.reloading > 0 && game.reloadTotal > 0) ? 1 - game.reloading / game.reloadTotal : 0;
  const dip = Math.sin(Math.PI * clamp(rl, 0, 1));
  const k = vm.kick;
  // narrower screens (portrait) need the gun pulled in a little
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const baseX = aspect < 1 ? 0.1 : 0.15;
  const baseY = aspect < 1 ? -0.13 : -0.16;
  const sl = player.slideDrop || 0;
  vm.group.position.set(
    baseX + bobX - vm.lookX * 0.35,
    baseY - bobY - dip * 0.09 - vm.lookY * 0.22 - sl * 0.42,
    -0.5 + k * 0.14 + sl * 0.16
  );
  vm.group.rotation.set(
    0.02 - k * 0.7 + dip * 0.55 + sl * 0.5,
    -0.13 - vm.lookX * 0.8,
    0.01 + dip * 0.3 + vm.lookX * 0.5 - sl * 0.35
  );
}

function selectViewModel(i) {
  if (!viewmodel) return;
  viewmodel.guns.forEach((m, k) => { m.visible = k === i; });
  const o = VM_MUZZLE[i] || VM_MUZZLE[0];
  viewmodel.muzzle.position.set(o[0], o[1], o[2]);
}

/* ---------------- zombie meshes ---------------- */
const ZTYPES = {
  walker: { hp: 54, speed: 1.75, dmg: 9, radius: 0.42, score: 10, scale: 1.0, skin: 0x8c9b74, cloth: 0x4a3f35, growl: 1, name: 'زومبي', col: '#ff4d4d' },
  runner: { hp: 34, speed: 3.6, dmg: 7, radius: 0.38, score: 15, scale: 0.94, skin: 0x9aa06a, cloth: 0x6b2f2f, growl: 1.6, name: 'عدّاء', col: '#ff6b3d' },
  brute: { hp: 200, speed: 1.3, dmg: 22, radius: 0.62, score: 40, scale: 1.5, skin: 0x7c8a68, cloth: 0x2f3a45, growl: 0.7, name: 'ضخم', col: '#ff8a4d' },
  boss: { hp: 620, speed: 1.55, dmg: 32, radius: 0.85, score: 180, scale: 2.05, skin: 0x6f7a5a, cloth: 0x2a1030, growl: 0.5, name: 'الزعيم', col: '#ff4de0', boss: true },
  crawler: { hp: 26, speed: 3.05, dmg: 6, radius: 0.3, score: 12, scale: 0.66, skin: 0x8a9a70, cloth: 0x3d4a33, growl: 1.8, name: 'زاحف', col: '#a8e05f', crawl: true },
  exploder: { hp: 42, speed: 2.2, dmg: 0, radius: 0.46, score: 22, scale: 1.06, skin: 0xa8b06a, cloth: 0x7a2b1e, growl: 1.1, name: 'متفجر', col: '#ffb03d', boom: { r: 3.3, d: 34 } },
  armored: { hp: 135, speed: 1.5, dmg: 14, radius: 0.47, score: 30, scale: 1.08, skin: 0x7d8a6a, cloth: 0x2b3138, growl: 0.9, name: 'مدرّع', col: '#c9d3dd', armor: 0.55 },
  jumper: { hp: 46, speed: 2.5, dmg: 11, radius: 0.4, score: 24, scale: 0.95, skin: 0x94a06a, cloth: 0x5a2f4a, growl: 1.4, name: 'نطّاط', col: '#ffd166', leap: true },
  spitter: { hp: 62, speed: 1.65, dmg: 9, radius: 0.42, score: 28, scale: 1.0, skin: 0x7f9a5c, cloth: 0x30422e, growl: 1.2, name: 'رامي', col: '#7bff9e', ranged: true },
  screamer: { hp: 95, speed: 1.95, dmg: 8, radius: 0.44, score: 32, scale: 1.02, skin: 0x9a8f74, cloth: 0x4a1f33, growl: 1.0, name: 'صرّاخ', col: '#e07bff', scream: true },
  ghost: { hp: 72, speed: 1.9, dmg: 12, radius: 0.42, score: 35, scale: 1.0, skin: 0xbcd8e0, cloth: 0x2a3b4a, growl: 0.8, name: 'شبح', col: '#9fe8ff', ghost: true }
};

const zombies = [];

function createZombie(typeName, x, z, hpMul, spdMul) {
  hpMul = hpMul || 1; spdMul = spdMul || 1;
  const T = ZTYPES[typeName] || ZTYPES.walker;
  const g = new THREE.Group();
  const skinHex = new THREE.Color(T.skin).offsetHSL(rnd(-0.03, 0.03), rnd(-0.08, 0.04), rnd(-0.07, 0.06)).getHex();
  const clothHex = new THREE.Color(T.cloth).offsetHSL(rnd(-0.05, 0.05), rnd(-0.1, 0.05), rnd(-0.07, 0.07)).getHex();
  const skinM = mat(skinHex);
  const clothM = mat(clothHex);
  const pantsM = mat(0x33383f);
  const darkM = mat(0x14171b);
  const mats = [skinM, clothM, pantsM];

  const legL = limb(0.23, 0.84, 0.25, pantsM, -0.15, 0.88, 0);
  const legR = limb(0.23, 0.84, 0.25, pantsM, 0.15, 0.88, 0);
  const torso = boxMesh(0.6, 0.78, 0.36, clothM, 0, 1.28, 0);
  const chest = boxMesh(0.5, 0.3, 0.06, skinM, 0, 1.34, 0.2);
  const head = boxMesh(0.33, 0.35, 0.33, skinM, 0, 1.83, 0.03);
  const jaw = boxMesh(0.24, 0.1, 0.06, darkM, 0, 1.73, 0.19);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const eyeL = boxMesh(0.06, 0.06, 0.04, eyeMat, -0.08, 1.87, 0.19);
  const eyeR = boxMesh(0.06, 0.06, 0.04, eyeMat, 0.08, 1.87, 0.19);

  const armL = limb(0.16, 0.66, 0.18, skinM, -0.38, 1.56, 0);
  const armR = limb(0.16, 0.66, 0.18, skinM, 0.38, 1.56, 0);
  armL.rotation.x = -1.45; armR.rotation.x = -1.5;
  armL.rotation.z = 0.12; armR.rotation.z = -0.12;

  const shadow = blobShadow(1.35, 0.03);

  g.add(legL, legR, torso, chest, head, jaw, eyeL, eyeR, armL, armR, shadow);

  // --- per-type extras ---
  if (T.armor) {
    const plateM = mat(0x9aa6b0, { metal: true });
    const helmet = boxMesh(0.38, 0.22, 0.38, plateM, 0, 1.95, 0.03);
    const vest = boxMesh(0.66, 0.5, 0.42, plateM, 0, 1.3, 0);
    g.add(helmet, vest);
    mats.push(plateM);
  }
  if (T.boom) {
    const bellyM = mat(0x9ed36a);
    bellyM.emissive = new THREE.Color(0x2f7a1e);
    const belly = boxMesh(0.66, 0.5, 0.46, bellyM, 0, 1.18, 0.02);
    g.add(belly);
    mats.push(bellyM);
  }
  if (T.ghost) {
    [skinM, clothM, pantsM].forEach((m) => { m.transparent = true; m.opacity = 0.38; m.depthWrite = false; });
  }
  if (T.crawl) {
    legL.position.y = 0.5; legR.position.y = 0.5;
    torso.position.y = 0.86; chest.position.y = 0.92; head.position.y = 1.3; jaw.position.y = 1.2;
    eyeL.position.y = 1.34; eyeR.position.y = 1.34;
    armL.position.y = 1.05; armR.position.y = 1.05;
    torso.rotation.x = 0.55;
  }
  g.position.set(x, 0, z);
  const sc = T.scale * rnd(0.93, 1.07);
  g.scale.setScalar(sc);
  scene.add(g);

  const z0 = {
    group: g, type: typeName, hp: T.hp * hpMul, maxHp: T.hp * hpMul,
    speed: T.speed * spdMul, dmg: T.dmg, radius: T.radius * sc, score: T.score,
    alive: true, dead: false, deathT: 0, attackCd: rnd(0, 0.6), phase: rnd(0, TAU),
    mats: mats, hitFlash: 0, stagger: new THREE.Vector3(), scale: sc,
    armorVal: T.armor || 0, sees: true, lostT: 0, losT: Math.random() * 0.4,
    leapT: 0, leapCd: rnd(0.3, 1.4), leapDir: { x: 0, z: 1 }, leapTotal: 1,
    spitCd: rnd(1.2, 2.6), screamCd: rnd(2, 5), stage: 0, bar: null,
    parts: { legL: legL, legR: legR, armL: armL, armR: armR, torso: torso, head: head }
  };
  zombies.push(z0);
  return z0;
}

/* ============================================================
   PARTICLES / TRACERS / MUZZLE
   ============================================================ */
const PMAX = IS_MOBILE ? 380 : 700;
const particles = (function () {
  const pos = new Float32Array(PMAX * 3);
  const col = new Float32Array(PMAX * 3);
  const siz = new Float32Array(PMAX);
  const alp = new Float32Array(PMAX);
  const vel = new Float32Array(PMAX * 3);
  const life = new Float32Array(PMAX);
  const maxLife = new Float32Array(PMAX);
  const grav = new Float32Array(PMAX);
  let cursor = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));

  const vs = [
    'attribute vec3 aColor; attribute float aSize; attribute float aAlpha;',
    'varying vec3 vColor; varying float vAlpha;',
    'void main(){ vColor=aColor; vAlpha=aAlpha;',
    'vec4 mv = modelViewMatrix * vec4(position,1.0);',
    'gl_PointSize = aSize * (320.0 / max(0.001,-mv.z));',
    'gl_Position = projectionMatrix * mv; }'
  ].join('\n');
  const fs = [
    'varying vec3 vColor; varying float vAlpha;',
    'void main(){ vec2 d = gl_PointCoord - vec2(0.5);',
    'float r = length(d); if(r>0.5) discard;',
    'float a = vAlpha * smoothstep(0.5,0.12,r);',
    'gl_FragColor = vec4(vColor, a); }'
  ].join('\n');

  const material = new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false,
    blending: THREE.NormalBlending
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;

  function spawn(x, y, z, vx, vy, vz, color, size, lifeSec, gravity) {
    const i = cursor; cursor = (cursor + 1) % PMAX;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
    siz[i] = size; life[i] = lifeSec; maxLife[i] = lifeSec; grav[i] = gravity === undefined ? 9 : gravity;
    alp[i] = 1;
  }
  function burst(p, n, opts) {
    const o = opts || {};
    n = Math.max(1, Math.round(n * FX_MUL));
    for (let k = 0; k < n; k++) {
      const sp = o.speed || 3;
      spawn(p.x, p.y, p.z,
        rnd(-sp, sp), rnd(0, sp * (o.up || 1)), rnd(-sp, sp),
        o.color || { r: 1, g: 1, b: 1 }, o.size || 0.14, rnd(0.3, o.life || 0.8), o.gravity);
    }
  }
  function update(dt) {
    for (let i = 0; i < PMAX; i++) {
      if (life[i] <= 0) { if (alp[i] !== 0) { alp[i] = 0; } continue; }
      life[i] -= dt;
      vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < 0.03) { pos[i * 3 + 1] = 0.03; vel[i * 3 + 1] *= -0.25; vel[i * 3] *= 0.6; vel[i * 3 + 2] *= 0.6; }
      alp[i] = Math.max(0, life[i] / maxLife[i]);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
  }
  return { points: points, spawn: spawn, burst: burst, update: update };
})();

let tracers = null;
function makeTracers() {
  const pool = [];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  for (let i = 0; i < 14; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const m = new THREE.LineBasicMaterial({ color: 0xffe6a8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(g, m);
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    pool.push({ line: line, life: 0 });
  }
  let cursor = 0;
  function fire(from, to) {
    const t = pool[cursor]; cursor = (cursor + 1) % pool.length;
    const p = t.line.geometry.attributes.position;
    p.setXYZ(0, from.x, from.y, from.z);
    p.setXYZ(1, to.x, to.y, to.z);
    p.needsUpdate = true;
    t.line.material.opacity = 0.95;
    t.line.visible = true;
    t.life = 0.055;
  }
  function update(dt) {
    for (let i = 0; i < pool.length; i++) {
      const t = pool[i];
      if (t.life > 0) {
        t.life -= dt;
        t.line.material.opacity = Math.max(0, t.life / 0.055) * 0.95;
        if (t.life <= 0) t.line.visible = false;
      }
    }
  }
  return { fire: fire, update: update };
}

let muzzle = null;
function makeMuzzle() {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: TEX.glow, color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0
  }));
  sprite.scale.set(1.1, 1.1, 1);
  scene.add(sprite);
  const light = new THREE.PointLight(0xffc06a, 0, 12, 2);
  scene.add(light);
  let t = 0;
  return {
    flash(pos, size) {
      sprite.position.copy(pos);
      sprite.scale.setScalar(size || 1.1);
      sprite.material.opacity = 1;
      light.position.copy(pos);
      light.intensity = 26;
      t = 0.06;
    },
    update(dt) {
      if (t > 0) {
        t -= dt;
        sprite.material.opacity = Math.max(0, t / 0.06);
        light.intensity = Math.max(0, (t / 0.06) * 26);
      }
    }
  };
}

/* ============================================================
   WEAPONS & SHOOTING
   ============================================================ */
const WEAPONS = [
  { id: 'pistol', name: 'مسدس', dmg: 33, magSize: 12, mag: 12, reserve: 60, maxReserve: 144,
    rate: 0.19, reloadTime: 1.05, spread: 0.009, pellets: 1, recoil: 0.020, auto: false, sfx: 'pistol', unlockWave: 0 },
  { id: 'smg', name: 'رشاش', dmg: 16, magSize: 30, mag: 30, reserve: 90, maxReserve: 270,
    rate: 0.082, reloadTime: 1.45, spread: 0.026, pellets: 1, recoil: 0.012, auto: true, sfx: 'smg', unlockWave: 3 },
  { id: 'shotgun', name: 'شوزن', dmg: 13, magSize: 6, mag: 6, reserve: 24, maxReserve: 60,
    rate: 0.70, reloadTime: 1.95, spread: 0.068, pellets: 8, recoil: 0.048, auto: false, sfx: 'shotgun', unlockWave: 5 },
  { id: 'taser', name: 'صاعق', dmg: 16, magSize: 4, mag: 4, reserve: 8, maxReserve: 20,
    rate: 0.8, reloadTime: 1.5, spread: 0, pellets: 1, recoil: 0.012, auto: false, sfx: 'zap', unlockWave: 6, kind: 'taser', range: 7.5 },
  { id: 'sniper', name: 'قناصة', dmg: 145, magSize: 5, mag: 5, reserve: 20, maxReserve: 45,
    rate: 1.15, reloadTime: 2.3, spread: 0.0015, pellets: 1, recoil: 0.06, auto: false, sfx: 'shotgun', unlockWave: 7, kind: 'sniper', scope: true },
  { id: 'flamer', name: 'قاذف لهب', dmg: 11, magSize: 120, mag: 120, reserve: 240, maxReserve: 600,
    rate: 0.055, reloadTime: 2.8, spread: 0.05, pellets: 1, recoil: 0.005, auto: true, sfx: 'flame', unlockWave: 9, kind: 'flame', range: 7.6 },
  { id: 'heavy', name: 'مدفع رشاش', dmg: 26, magSize: 70, mag: 70, reserve: 210, maxReserve: 560,
    rate: 0.075, reloadTime: 3.0, spread: 0.055, pellets: 1, recoil: 0.032, auto: true, sfx: 'smg', unlockWave: 11 },
  { id: 'knife', name: 'سكينة', dmg: 95, magSize: 0, mag: 0, reserve: 0, maxReserve: 0,
    rate: 0.5, reloadTime: 0, spread: 0, pellets: 1, recoil: 0.02, auto: false, sfx: 'slash', unlockWave: 1, kind: 'melee', range: 2.4 }
];
const AMMO_START = WEAPONS.map((w) => ({ mag: w.magSize, res: w.reserve }));

const game = {
  state: 'menu', time: 0, score: 0, kills: 0, wave: 0,
  spawnQueue: [], spawnTimer: 0, waveGap: 0, waveActive: false,
  lastShot: 0, reloading: 0, reloadTotal: 0, shake: 0, hitmark: 0,
  best: 0, killStreak: 0, hudDirty: true, lowHpWarned: false,
  shots: 0, hits: 0, weaponKills: [0, 0, 0], streakBest: 0, startT: 0, credits: 0
};

function curWeapon() { return WEAPONS[player.weapon]; }

/* --- analytic ray tests --- */
function rayAABB(ox, oy, oz, dx, dy, dz, b) {
  let tmin = 0, tmax = 1e9;
  // x
  if (Math.abs(dx) < 1e-8) { if (ox < b.x1 || ox > b.x2) return Infinity; }
  else {
    let t1 = (b.x1 - ox) / dx, t2 = (b.x2 - ox) / dx;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  // z
  if (Math.abs(dz) < 1e-8) { if (oz < b.z1 || oz > b.z2) return Infinity; }
  else {
    let t1 = (b.z1 - oz) / dz, t2 = (b.z2 - oz) / dz;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  // y (0 .. h)
  if (Math.abs(dy) < 1e-8) { if (oy < 0 || oy > b.h) return Infinity; }
  else {
    let t1 = (0 - oy) / dy, t2 = (b.h - oy) / dy;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin > 0 ? tmin : (tmax > 0 ? 0 : Infinity);
}
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz;
  const b = lx * dx + ly * dy + lz * dz;
  const c = lx * lx + ly * ly + lz * lz - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  return t >= 0 ? t : Infinity;
}

function wallDistance(o, d) {
  let best = 400;
  for (let i = 0; i < colliders.length; i++) {
    const t = rayAABB(o.x, o.y, o.z, d.x, d.y, d.z, colliders[i]);
    if (t < best) best = t;
  }
  if (d.y < -1e-4) {
    const t = -o.y / d.y;
    if (t > 0 && t < best) best = t;
  }
  return best;
}

const _aimDir = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const BLOOD = { r: 0.72, g: 0.06, b: 0.09 };
const SPARK = { r: 1, g: 0.82, b: 0.42 };
const DUST = { r: 0.62, g: 0.62, b: 0.66 };

const FLAME_C = { r: 1, g: 0.52, b: 0.12 };

function punch() {
  if (game.time - (game.lastPunch || 0) < 0.55) return;
  game.lastPunch = game.time;
  Sfx.slash();
  if (viewmodel) viewmodel.kick = 0.12;
  const cp = camera.position;
  camera.getWorldDirection(_aimDir);
  let best = null, bestD = 1e9;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const gp = z.group.position;
    const dx = gp.x - cp.x, dz = gp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.0) continue;
    const dot = (dx * _aimDir.x + dz * _aimDir.z) / (d || 1);
    if (dot < 0.5) continue;
    if (d < bestD) { bestD = d; best = z; }
  }
  if (best) {
    damageZombie(best, 42, false, { x: best.group.position.x, y: best.group.position.y + 1.2, z: best.group.position.z });
    game.hitmark = 0.14;
    game.shake = Math.min(0.4, game.shake + 0.08);
  }
}

function meleeSwing(w) {
  if (game.time - (game.lastMelee || 0) < w.rate) return;
  game.lastMelee = game.time;
  Sfx.slash();
  if (viewmodel) viewmodel.kick = 0.2;
  const cp = camera.position;
  camera.getWorldDirection(_aimDir);
  let hits = 0;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const gp = z.group.position;
    const dx = gp.x - cp.x, dz = gp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > w.range) continue;
    const dot = (dx * _aimDir.x + dz * _aimDir.z) / (d || 1);
    if (dot < 0.55) continue;
    damageZombie(z, w.dmg, false, { x: gp.x, y: gp.y + 1.2, z: gp.z });
    hits++;
  }
  if (hits) { game.hitmark = 0.16; Sfx.hit(); game.hits++; }
  game.shots++;
}

function flameTick(w) {
  quietDmg = true;
  const cp = camera.position;
  camera.getWorldDirection(_aimDir);
  let hit = false;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const gp = z.group.position;
    const dx = gp.x - cp.x, dz = gp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > w.range) continue;
    const dot = (dx * _aimDir.x + dz * _aimDir.z) / (d || 1);
    if (dot < 0.87) continue;
    damageZombie(z, w.dmg, false, { x: gp.x, y: gp.y + 1.0, z: gp.z });
    z.burn = Math.max(z.burn || 0, 2.2);
    hit = true;
  }
  if (viewmodel && camMode === 'fp') viewmodel.muzzle.getWorldPosition(_muzzlePos);
  else player.gunMount.getWorldPosition(_muzzlePos);
  const d0 = _aimDir;
  for (let k = 0; k < 3; k++) {
    particles.spawn(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z,
      d0.x * 9 + rnd(-1.6, 1.6), d0.y * 9 + rnd(-0.6, 1.4), d0.z * 9 + rnd(-1.6, 1.6),
      FLAME_C, 0.22, rnd(0.35, 0.6), 1.2);
  }
  quietDmg = false;
  muzzle.flash(_muzzlePos, 0.55);
  game.shake = Math.min(0.3, game.shake + 0.004);
  Sfx.flame();
  if (hit) game.hitmark = 0.08;
}

function zap(w) {
  const cp = camera.position;
  camera.getWorldDirection(_aimDir);
  let best = null, bestD = 1e9;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const gp = z.group.position;
    const dx = gp.x - cp.x, dz = gp.z - cp.z;
    const d = Math.hypot(dx, dz);
    if (d > w.range) continue;
    const dot = (dx * _aimDir.x + dz * _aimDir.z) / (d || 1);
    if (dot < 0.9) continue;
    if (d < bestD) { bestD = d; best = z; }
  }
  if (viewmodel && camMode === 'fp') viewmodel.muzzle.getWorldPosition(_muzzlePos);
  else player.gunMount.getWorldPosition(_muzzlePos);
  const end = best ? new THREE.Vector3(best.group.position.x, best.group.position.y + 1.2, best.group.position.z)
    : _muzzlePos.clone().addScaledVector(_aimDir, w.range);
  tracers.fire(_muzzlePos, end);
  for (let k = 0; k < 8; k++) {
    particles.spawn(end.x, end.y, end.z, rnd(-2, 2), rnd(0, 3), rnd(-2, 2), { r: 0.6, g: 0.85, b: 1 }, 0.09, rnd(0.2, 0.4), 6);
  }
  Sfx.zap();
  if (best) {
    damageZombie(best, w.dmg, false, end);
    best.stun = Math.max(best.stun || 0, 1.5);
    game.hitmark = 0.14;
    game.hits++;
  }
}

function shoot() {
  const w = curWeapon();
  if (game.reloading > 0) return;
  if (w.kind === 'melee') { meleeSwing(w); return; }
  if (w.kind === 'flame') {
    if (w.mag <= 0) { if (w.reserve > 0) startReload(); else punch(); return; }
    w.mag--; game.shots++; game.lastShot = game.time; game.hudDirty = true;
    flameTick(w);
    return;
  }
  if (w.kind === 'taser') {
    if (w.mag <= 0) { if (w.reserve > 0) { Sfx.empty(); startReload(); } else punch(); return; }
    w.mag--; game.shots++; game.lastShot = game.time; game.hudDirty = true;
    zap(w);
    return;
  }
  if (w.mag <= 0) { if (w.reserve > 0) { Sfx.empty(); startReload(); } else punch(); return; }
  w.mag--;
  game.shots++;
  game.lastShot = game.time;
  player.recoilT = 0.09;
  Sfx.shoot(w.sfx);
  camera.getWorldDirection(_aimDir);
  const camPos = camera.position;
  if (camMode === 'fp' && viewmodel) {
    viewmodel.muzzle.getWorldPosition(_muzzlePos);
    viewmodel.kick = 0.09;
  } else {
    player.gunMount.getWorldPosition(_muzzlePos);
  }

  // muzzle flash at the gun, plus a light pop
  muzzle.flash(_muzzlePos, w.id === 'shotgun' ? 1.5 : 1.0);
  particles.burst(_muzzlePos, 5, { color: SPARK, speed: 1.4, size: 0.09, life: 0.25, up: 0.4, gravity: 3 });

  game.shake = Math.min(0.5, game.shake + w.recoil * 6);
  cgap = Math.min(24, cgap + 6);
  // recoil kicks the view up a little
  camPitch = clamp(camPitch + w.recoil * 0.9, -1.0, 0.65);
  camYaw += rnd(-w.recoil, w.recoil) * 0.35;

  const pellets = w.pellets;
  let anyHit = false, anyHead = false;
  for (let p = 0; p < pellets; p++) {
    const spread = w.spread * (pellets > 1 ? rnd(0.4, 1.15) : 1);
    const d = _aimDir.clone();
    d.x += rnd(-spread, spread); d.y += rnd(-spread, spread); d.z += rnd(-spread, spread);
    d.normalize();

    const tWall = wallDistance(camPos, d);
    let bestT = Math.min(tWall, 220), bestZ = null, bestHead = false;

    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (!z.alive) continue;
      const gp = z.group.position;
      const s = z.scale;
      const headT = raySphere(camPos.x, camPos.y, camPos.z, d.x, d.y, d.z, gp.x, gp.y + 1.86 * s, gp.z, 0.25 * s);
      const bodyT = raySphere(camPos.x, camPos.y, camPos.z, d.x, d.y, d.z, gp.x, gp.y + 1.12 * s, gp.z, 0.55 * s);
      const legT = raySphere(camPos.x, camPos.y, camPos.z, d.x, d.y, d.z, gp.x, gp.y + 0.5 * s, gp.z, 0.4 * s);
      let t = Infinity, head = false;
      if (headT < t) { t = headT; head = true; }
      if (bodyT < t) { t = bodyT; head = false; }
      if (legT < t) { t = legT; head = false; }
      if (t < bestT) { bestT = t; bestZ = z; bestHead = head; }
    }

    _hitPoint.copy(camPos).addScaledVector(d, Math.min(bestT, 200));
    tracers.fire(_muzzlePos, _hitPoint);

    if (bestZ) {
      const falloff = w.id === 'shotgun' ? clamp(1 - bestT / 26, 0.35, 1) : 1;
      const dmg = w.dmg * falloff * (bestHead ? 2.3 : 1);
      damageZombie(bestZ, dmg, bestHead, _hitPoint);
      anyHit = true; if (bestHead) anyHead = true;
    } else if (bestT < 200) {
      particles.burst(_hitPoint, 4, { color: DUST, speed: 1.6, size: 0.08, life: 0.4, up: 0.7, gravity: 6 });
    }
  }
  if (anyHit) { game.hits++; game.hitmark = 0.16; if (anyHead) Sfx.headshot(); else Sfx.hit(); }
  game.hudDirty = true;
}

function startReload() {
  const w = curWeapon();
  if (game.reloading > 0 || w.mag >= w.magSize || w.reserve <= 0) return;
  game.reloading = w.reloadTime * (player.reloadMul || 1);
  game.reloadTotal = game.reloading;
  Sfx.reload();
  game.hudDirty = true;
}
function finishReload() {
  const w = curWeapon();
  const need = w.magSize - w.mag;
  const take = Math.min(need, w.reserve);
  w.mag += take; w.reserve -= take;
  game.reloading = 0;
  game.hudDirty = true;
}
function switchWeapon(i) {
  if (i === player.weapon) return;
  if (!player.unlocked[i]) return;
  if (game.reloading > 0 && curWeapon().kind !== 'melee') return;
  player.weapon = i;
  player.gunModels.forEach((m, k) => { m.visible = k === i; });
  selectViewModel(i);
  Sfx.reload();
  game.hudDirty = true;
}

/* ---------------- damage ---------------- */
let quietDmg = false;
function damageZombie(z, dmg, headshot, point) {
  if (!z.alive) return;
  dmg *= (player.dmgMul || 1);
  if (z.armorVal && !headshot) dmg *= (1 - z.armorVal);
  z.hp -= dmg;
  z.hitFlash = 1;
  const p = point || z.group.position;
  if (!quietDmg) popDamage(p, dmg, headshot);
  particles.burst(new THREE.Vector3(p.x, p.y, p.z), headshot ? 12 : 7,
    { color: BLOOD, speed: headshot ? 3.4 : 2.4, size: 0.11, life: 0.6, up: 1.2, gravity: 11 });
  if (z.hp <= 0) killZombie(z, headshot);
  else if (z.type === 'boss') {
    const frac = z.hp / z.maxHp;
    if (z.stage === 0 && frac < 0.66) {
      z.stage = 1; z.speed *= 1.15;
      showBanner('الزعيم غضبان', 'بيستدعي زومبي زيادة');
      announce('الزعيم غضبان');
      for (let k = 0; k < 3; k++) {
        const a = Math.random() * TAU, r = rnd(2, 3.5);
        createZombie('walker', z.group.position.x + Math.cos(a) * r, z.group.position.z + Math.sin(a) * r, 1.1, 1.05);
      }
    } else if (z.stage === 1 && frac < 0.33) {
      z.stage = 2; z.speed *= 1.2; z.enraged = true;
      showBanner('الزعيم في أقصى غضبه', 'ضرره وسرعته زادوا');
      for (let k = 0; k < 2; k++) {
        const a = Math.random() * TAU, r = rnd(2, 3.5);
        createZombie('runner', z.group.position.x + Math.cos(a) * r, z.group.position.z + Math.sin(a) * r, 1.1, 1.1);
      }
    }
  }
  game.hudDirty = true;
}

function killZombie(z, headshot) {
  z.alive = false; z.dead = true; z.deathT = 0;
  removeBar(z);
  if (z.type === 'exploder' && !z.exploded) {
    z.exploded = true;
    const T = ZTYPES.exploder;
    setTimeout(() => {
      if (game.state === 'playing') explodeAt(new THREE.Vector3(z.group.position.x, 0.9, z.group.position.z), T.boom.r, T.boom.d * 0.75);
    }, 60);
  }
  game.kills++;
  game.killStreak++;
  if (game.killStreak > game.streakBest) game.streakBest = game.killStreak;
  game.weaponKills[player.weapon] = (game.weaponKills[player.weapon] || 0) + 1;
  STORE.kills++;
  if (headshot) STORE.headshots++;
  if (z.type === 'boss') STORE.bosses++;
  if (game.kills % 5 === 0) saveStore();
  checkAch();
  game.score += z.score + (headshot ? 5 : 0);
  game.credits += 2;
  addXP(Math.max(2, Math.round(z.score / 2)));
  bumpDaily('kill', 1);
  if (headshot) bumpDaily('head', 1);
  if (z.type === 'boss') bumpDaily('boss', 1);
  if (game.card && game.card.id === 'vampire') player.hp = Math.min(player.maxHp, player.hp + 3);
  const gp = z.group.position;
  particles.burst(new THREE.Vector3(gp.x, gp.y + 1.1 * z.scale, gp.z), 18,
    { color: BLOOD, speed: 3.2, size: 0.13, life: 0.9, up: 1.4, gravity: 11 });
  if (z.type === 'boss' || z.type === 'brute') {
    game.shake = Math.min(0.6, game.shake + 0.22);
    Sfx.growl(z.type);
  }
  // drops
  const r = Math.random();
  if (z.type === 'boss') { spawnPickup('medkit', gp.x, gp.z); spawnPickup('ammo', gp.x + 0.9, gp.z + 0.6); }
  else if (r < 0.16) spawnPickup('ammo', gp.x, gp.z);
  else if (r < 0.22) spawnPickup('medkit', gp.x, gp.z);
  else if (r < 0.27) spawnPickup('armor', gp.x, gp.z);
  game.hudDirty = true;
}

function takeDamage(amount, fromPos) {
  if (!player.alive || game.state !== 'playing') return;
  if (player.invuln > 0) return;
  player.invuln = 0.32;
  let dmg = amount;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, dmg * 0.6);
    player.armor = Math.max(0, player.armor - absorbed);
    dmg -= absorbed;
    Sfx.armorHit();
  }
  player.hp -= dmg;
  game.shake = Math.min(0.8, game.shake + 0.16 + amount * 0.006);
  Sfx.hurt();
  showHitDir(fromPos);
  const df = $('damageFlash');
  df.style.opacity = String(clamp(0.35 + amount / 40, 0.35, 0.95));
  setTimeout(() => { df.style.opacity = '0'; }, 130);
  if (player.hp <= 0) { player.hp = 0; gameOver(); }
  game.hudDirty = true;
}

/* ---------------- pickups ---------------- */
function spawnPickup(type, x, z) {
  const g = new THREE.Group();
  if (type === 'ammo') {
    g.add(boxMesh(0.5, 0.3, 0.36, mat(0x9a7a2a), 0, 0, 0));
    g.add(boxMesh(0.52, 0.08, 0.38, mat(0x2a2a2a), 0, 0.06, 0));
  } else if (type === 'armor') {
    g.add(boxMesh(0.44, 0.42, 0.3, mat(0x2f6f9a), 0, 0, 0));
    g.add(boxMesh(0.5, 0.12, 0.34, mat(0x9fd8ff), 0, 0.1, 0));
  } else {
    g.add(boxMesh(0.48, 0.34, 0.34, mat(0xe8eef4), 0, 0, 0));
    g.add(boxMesh(0.3, 0.1, 0.36, mat(0xc0392b), 0, 0.02, 0));
    g.add(boxMesh(0.1, 0.28, 0.36, mat(0xc0392b), 0, 0.02, 0));
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: TEX.glow, color: type === 'ammo' ? 0xffd166 : (type === 'armor' ? 0x7ec8ff : 0x6ee7a0),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55
  }));
  glow.scale.set(1.8, 1.8, 1);
  g.add(glow);
  g.position.set(clamp(x, -ARENA + 2, ARENA - 2), 0.75, clamp(z, -ARENA + 2, ARENA - 2));
  scene.add(g);
  pickups.push({ type: type, mesh: g, t: 0, taken: false });
}

function updateBarrelsAndDoors(dt) {
  const p = player;
  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    if (!b.alive || !b.burning) continue;
    b.burnT -= dt;
    if (b.burnT <= 0) {
      b.burnT = 0.06;
      particles.spawn(b.x + rnd(-0.3, 0.3), 1.35, b.z + rnd(-0.3, 0.3),
        rnd(-0.3, 0.3), rnd(1.4, 2.6), rnd(-0.3, 0.3),
        { r: 1, g: rnd(0.45, 0.75), b: 0.12 }, 0.16, 0.5, -1.2);
    }
    // burn anything standing in the fire
    for (let j = 0; j < zombies.length; j++) {
      const z = zombies[j];
      if (!z.alive) continue;
      const gp = z.group.position;
      if (Math.hypot(gp.x - b.x, gp.z - b.z) < 2.1) {
        damageZombie(z, 9 * dt, false, { x: gp.x, y: gp.y + 1.1, z: gp.z });
        z.burn = Math.max(z.burn || 0, 0.8);
      }
    }
    if (p.alive && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 1.9) takeDamage(6 * dt, new THREE.Vector3(b.x, 1, b.z));
  }
  // zombies break closed doors
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    if (d.open || d.broken) continue;
    let hitter = null;
    for (let j = 0; j < zombies.length; j++) {
      const z = zombies[j];
      if (!z.alive) continue;
      const gp = z.group.position;
      if (Math.abs(gp.x - d.x) < d.w / 2 + 1.0 && Math.abs(gp.z - d.z) < 1.4) { hitter = z; break; }
    }
    if (hitter) {
      d.hp -= 22 * dt;
      if (Math.random() < dt * 3) particles.spawn(d.x + rnd(-1, 1), rnd(0.6, 2.2), d.z, rnd(-1, 1), rnd(0, 1), rnd(-1, 1),
        { r: 0.8, g: 0.6, b: 0.3 }, 0.1, 0.35, 6);
      if (d.hp <= 0) {
        d.broken = true; d.col.off = true;
        d.panel.position.y = 3.6; d.bars.position.y = 4.32;
        Sfx.boom();
        showToast('الباب اتكسر!');
        game.hudDirty = true;
      }
    }
  }
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    p.mesh.rotation.y += dt * 1.8;
    p.mesh.position.y = 0.75 + Math.sin(p.t * 2.4) * 0.12;
    const dx = p.mesh.position.x - player.pos.x, dz = p.mesh.position.z - player.pos.z;
    if (dx * dx + dz * dz < 1.5 * 1.5 && player.alive) {
      if (p.type === 'ammo') {
        WEAPONS.forEach((w) => { if (w.mag !== undefined) w.reserve = Math.min(w.maxReserve, w.reserve + Math.ceil(w.magSize * 1.2)); });
      } else if (p.type === 'armor') {
        player.armor = Math.min(player.maxArmor, player.armor + 40);
      } else {
        player.hp = Math.min(player.maxHp, player.hp + 35);
      }
      Sfx.pickup();
      scene.remove(p.mesh);
      pickups.splice(i, 1);
      game.hudDirty = true;
    }
  }
}

/* ---------------- waves ---------------- */
const SPAWNS = [];
for (let a = 0; a < 12; a++) {
  const ang = (a / 12) * TAU;
  SPAWNS.push({ x: Math.cos(ang) * (ARENA - 3.5), z: Math.sin(ang) * (ARENA - 3.5) });
}

function buildWaveQueue(n) {
  const q = [];
  const walkers = 4 + Math.floor(n * 1.5);
  const runners = n >= 2 ? Math.floor(n * 0.7) : 0;
  const brutes = n >= 4 ? Math.floor((n - 3) * 0.55) : 0;
  const crawlers = n >= 2 ? Math.floor(n * 0.45) : 0;
  const exploders = n >= 3 ? Math.floor((n - 2) * 0.4) : 0;
  const armored = n >= 4 ? Math.floor((n - 3) * 0.4) : 0;
  const jumpers = n >= 5 ? Math.floor((n - 4) * 0.35) : 0;
  const spitters = n >= 6 ? Math.floor((n - 5) * 0.35) : 0;
  const screamers = n >= 7 ? Math.floor((n - 6) * 0.3) : 0;
  const ghosts = n >= 8 ? Math.floor((n - 7) * 0.35) : 0;
  const bosses = n % 5 === 0 ? Math.floor(n / 5) : 0;
  for (let i = 0; i < walkers; i++) q.push('walker');
  for (let i = 0; i < runners; i++) q.push('runner');
  for (let i = 0; i < brutes; i++) q.push('brute');
  for (let i = 0; i < crawlers; i++) q.push('crawler');
  for (let i = 0; i < exploders; i++) q.push('exploder');
  for (let i = 0; i < armored; i++) q.push('armored');
  for (let i = 0; i < jumpers; i++) q.push('jumper');
  for (let i = 0; i < spitters; i++) q.push('spitter');
  for (let i = 0; i < screamers; i++) q.push('screamer');
  for (let i = 0; i < ghosts; i++) q.push('ghost');
  for (let i = 0; i < bosses; i++) q.push('boss');
  // keep late waves from dragging: trim plain walkers once the queue gets long
  while (q.length > 46) {
    const wi = q.indexOf('walker');
    if (wi < 0) break;
    q.splice(wi, 1);
  }
  // shuffle
  for (let i = q.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = q[i]; q[i] = q[j]; q[j] = t; }
  return q;
}

function startWave(n) {
  hideUpgrades();
  game.wave = n;
  game.waveActive = true;
  game.spawnQueue = buildWaveQueue(n);
  game.spawnTimer = 0.4;
  Music.setLevel(n);
  Music.setBoss(game.spawnQueue.indexOf('boss') >= 0);
  game.hudDirty = true;
  Sfx.wave();
  // each wave rolls a time of day and a weather
  const phase = n % 3 === 1 ? 'night' : (n % 3 === 2 ? 'dusk' : 'day');
  const wr = Math.random();
  const weather = n === 1 ? 'clear' : (wr < 0.45 ? 'clear' : wr < 0.7 ? 'rain' : wr < 0.86 ? 'fog' : 'storm');
  setEnvironment(phase, weather);
  const phaseLabel = phase === 'night' ? 'ليل' : phase === 'dusk' ? 'مغرب' : 'نهار';
  setTimeout(() => showToast('الموجة ' + n + ': ' + phaseLabel + ' — ' + WEATHER[weather].label), 900);
  showBanner('الموجة ' + n, game.spawnQueue.length + ' زومبي جايين');
  announce('الموجة ' + n);
  // unlock weapons
  WEAPONS.forEach((w, i) => {
    if (!player.unlocked[i] && n >= w.unlockWave) {
      player.unlocked[i] = true;
      setTimeout(() => showBanner('سلاح جديد: ' + w.name, 'اضغط ' + (i + 1) + ' أو ⇄ للتبديل'), 1600);
    }
  });
  // between-wave supply
  if (n > 1) {
    spawnPickup('ammo', player.pos.x + rnd(-4, 4), player.pos.z + rnd(-4, 4));
    spawnPickup('medkit', player.pos.x + rnd(-5, 5), player.pos.z + rnd(-5, 5));
    if (player.armor < player.maxArmor) spawnPickup('armor', player.pos.x + rnd(-5, 5), player.pos.z + rnd(-5, 5));
  }
}

function aliveZombies() {
  let c = 0;
  for (let i = 0; i < zombies.length; i++) if (zombies[i].alive) c++;
  return c;
}

function updateWaves(dt) {
  const maxAlive = IS_MOBILE ? 14 : 20;
  if (game.waveActive) {
    if (game.spawnQueue.length > 0) {
      game.spawnTimer -= dt;
      if (game.spawnTimer <= 0 && aliveZombies() < maxAlive) {
        const type = game.spawnQueue.shift();
        let spot = SPAWNS[0], bestD = -1;
        for (let k = 0; k < 6; k++) {
          const s = pick(SPAWNS);
          const d = (s.x - player.pos.x) * (s.x - player.pos.x) + (s.z - player.pos.z) * (s.z - player.pos.z);
          if (d > bestD) { bestD = d; spot = s; }
        }
        const hpMul = 1 + (game.wave - 1) * 0.085;
        const spdMul = Math.min(1.55, 1 + (game.wave - 1) * 0.022);
        const sp = new THREE.Vector3(spot.x + rnd(-1.5, 1.5), 0, spot.z + rnd(-1.5, 1.5));
        resolveCollisions(sp, 0.7);   // never spawn inside a wall or a crate
        createZombie(type, sp.x, sp.z, hpMul, spdMul);
        if (Math.random() < 0.25) Sfx.growl(type);
        game.spawnTimer = Math.max(0.28, 0.75 - game.wave * 0.03);
      }
    } else if (aliveZombies() === 0) {
      // wave cleared
      game.waveActive = false;
      STORE.waves++; saveStore(); checkAch();
      game.waveGap = 5.5;
      game.score += 60 * game.wave;
      game.credits += 25;
      addXP(20 + 10 * game.wave);
      bumpDaily('wave', 1);
      player.grenades = Math.min(player.maxGrenades, player.grenades + 1);
      showUpgrades();
      showBanner('خلصت الموجة ' + game.wave, '+' + (60 * game.wave) + ' نقطة');
      game.hudDirty = true;
    }
  } else if (game.state === 'playing') {
    game.waveGap -= dt;
    if (game.waveGap <= 0) startWave(game.wave + 1);
  }
}

/* ============================================================
   MOVEMENT / COLLISION / CAMERA
   ============================================================ */
function groundHeightAt(x, z, y) {
  let h = 0;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.off) continue;
    let top;
    if (b.ramp !== undefined) top = b.ramp;          // ramps, roofs, stairs
    else if (b.top) {
      top = b.h;                                     // climbable low prop
      if (y !== undefined && y < top - 0.22) continue; // standing beside it, not on it
    } else continue;
    if (top > h && x > b.x1 - 0.15 && x < b.x2 + 0.15 && z > b.z1 - 0.15 && z < b.z2 + 0.15) h = top;
  }
  return h;
}

function resolveCollisions(pos, radius, skipBelow, feetY) {
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.off || b.noPush) continue;
    if (feetY !== undefined && feetY > 0 && b.h && feetY >= b.h - 0.18) continue;
    if (skipBelow && b.h && b.h < skipBelow) continue;
    const cx = clamp(pos.x, b.x1, b.x2);
    const cz = clamp(pos.z, b.z1, b.z2);
    let dx = pos.x - cx, dz = pos.z - cz;
    let d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * radius;
        pos.z = cz + (dz / d) * radius;
      } else {
        // centre inside the box: push out along the shortest axis
        const l = pos.x - b.x1, r = b.x2 - pos.x, t = pos.z - b.z1, bo = b.z2 - pos.z;
        const m = Math.min(l, r, t, bo);
        if (m === l) pos.x = b.x1 - radius;
        else if (m === r) pos.x = b.x2 + radius;
        else if (m === t) pos.z = b.z1 - radius;
        else pos.z = b.z2 + radius;
      }
    }
  }
  pos.x = clamp(pos.x, -ARENA + 1.2, ARENA - 1.2);
  pos.z = clamp(pos.z, -ARENA + 1.2, ARENA - 1.2);
}

function pointBlocked(p) {
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (p.x > b.x1 - 0.15 && p.x < b.x2 + 0.15 && p.z > b.z1 - 0.15 && p.z < b.z2 + 0.15 && p.y < b.h + 0.1) return true;
  }
  return false;
}

let camYaw = 0, camPitch = -0.05, camDist = 5.2;
let camMode = 'fp';   // 'fp' = من عين اللاعب (default) | 'tp' = من ورا الكتف

function doJump() {
  if (!player.alive || game.state !== 'playing') return;
  if (!player.grounded) return;
  player.vy = 5.1 * (player.jumpMul || 1);
  player.grounded = false;
  Sfx.jump();
}
function doSlide() {
  if (!player.alive || game.state !== 'playing') return;
  if (player.slideT > 0 || player.slideCd > 0) return;
  if (player.stamina < 18) return;
  const mx = input.move.x, my = input.move.y;
  const m = Math.hypot(mx, my);
  player.slideDir = m > 0.15
    ? { x: (Math.sin(camYaw) * my - Math.cos(camYaw) * mx) / m, z: (Math.cos(camYaw) * my + Math.sin(camYaw) * mx) / m }
    : { x: Math.sin(camYaw), z: Math.cos(camYaw) };
  const dur = 0.7 * (player.slideMul || 1);
  player.slideT = dur;
  player.slideCd = dur + 0.5;
  player.stamina = Math.max(0, player.stamina - 18);
  player.invuln = Math.max(player.invuln, 0.2);
  game.hudDirty = true;
  Sfx.slide();
}

function doDash() {
  if (!player.alive || game.state !== 'playing') return;
  if (player.dashCd > 0 || player.stamina < 22) return;
  const mx = input.move.x, my = input.move.y;
  const m = Math.hypot(mx, my);
  player.dashDir = m > 0.15
    ? { x: (Math.sin(camYaw) * my - Math.cos(camYaw) * mx) / m, z: (Math.cos(camYaw) * my + Math.sin(camYaw) * mx) / m }
    : { x: Math.sin(camYaw), z: Math.cos(camYaw) };
  player.dashT = 0.3;
  player.dashCd = 1.1;
  player.stamina = Math.max(0, player.stamina - 22);
  player.invuln = Math.max(player.invuln, 0.34);
  Sfx.dash();
}

/* ---------------- climb / mantle: pull yourself onto low ledges ---------------- */
function blockedAbove(x, z, top) {
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.off || b.noPush) continue;
    if (b.h <= top + 0.35) continue;
    if (x > b.x1 - 0.1 && x < b.x2 + 0.1 && z > b.z1 - 0.1 && z < b.z2 + 0.1) return true;
  }
  return false;
}
function findMantleTarget() {
  const p = player;
  const ix = input.move.x, iy = input.move.y;
  const m = Math.hypot(ix, iy);
  if (m < 0.25) return null;
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  const dx = (fx * iy + rx * ix) / m, dz = (fz * iy + rz * ix) / m;   // where the player is pushing
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.off || b.noPush || !b.top) continue;
    const top = b.h;
    if (top < p.y + 0.35 || top > p.y + 1.75) continue;               // must be a reachable lip
    const cx = clamp(p.pos.x, b.x1, b.x2), cz = clamp(p.pos.z, b.z1, b.z2);
    const ddx = cx - p.pos.x, ddz = cz - p.pos.z, d = Math.hypot(ddx, ddz);
    if (d > p.radius + 1.0) continue;                                 // a step or two away is close enough
    const nx = d > 1e-4 ? ddx / d : dx, nz = d > 1e-4 ? ddz / d : dz;
    if (nx * dx + nz * dz < 0.3) continue;                            // must push toward it
    const inset = Math.min(p.radius + 0.1, Math.max(0.14, (b.x2 - b.x1) / 2 - 0.05), Math.max(0.14, (b.z2 - b.z1) / 2 - 0.05));
    const tx = cx + nx * inset, tz = cz + nz * inset;
    if (blockedAbove(tx, tz, top)) continue;                          // no room to stand
    return { x: tx, z: tz, y: top };
  }
  return null;
}
function startMantle(t) {
  const p = player;
  p.mantleDur = 0.34;
  p.mantleT = p.mantleDur;
  p.mantleFrom = { x: p.pos.x, y: p.y, z: p.pos.z };
  p.mantleTo = t;
  p.mantleCd = 0.45;
  p.vy = 0;
  p.grounded = false;
  p.slideT = 0;
  p.invuln = Math.max(p.invuln, 0.15);
  game.hudDirty = true;
  Sfx.climb();
}

function updatePlayer(dt) {
  const p = player;
  p.invuln = Math.max(0, p.invuln - dt);
  if (!p.alive) return;

  // climb in progress: slide the body up and onto the ledge, ignoring input
  if (p.mantleT > 0) {
    p.mantleT -= dt;
    const k = clamp(1 - p.mantleT / p.mantleDur, 0, 1);
    const e = k * k * (3 - 2 * k);
    p.pos.x = lerp(p.mantleFrom.x, p.mantleTo.x, e);
    p.pos.z = lerp(p.mantleFrom.z, p.mantleTo.z, e);
    p.y = lerp(p.mantleFrom.y, p.mantleTo.y, Math.min(1, e * 1.35));
    p.vy = 0;
    p.group.position.set(p.pos.x, p.y, p.pos.z);
    p.parts.armL.rotation.x = -2.3 + e * 1.3;   // both hands reach up, then push down
    p.parts.armR.rotation.x = -2.3 + e * 1.3;
    p.parts.legL.rotation.x = -0.5 + e * 0.5;
    p.parts.legR.rotation.x = -0.3 + e * 0.3;
    if (p.mantleT <= 0) { p.mantleT = 0; p.y = p.mantleTo.y; p.grounded = true; }
    return;
  }

  // vertical: ground height (ramps and roofs) plus jumping
  const gh = groundHeightAt(p.pos.x, p.pos.z, p.y);
  if (!p.grounded) {
    p.vy -= 15 * dt;
    p.y += p.vy * dt;
    if (p.y <= gh) { p.y = gh; p.vy = 0; p.grounded = true; }
  } else if (p.y > gh + 0.02) {
    p.grounded = false; p.vy = 0;          // walked off an edge
  } else {
    p.y = gh;                              // walked up a step / ramp
  }
  if (p.dashCd > 0) p.dashCd -= dt;
  if (p.dashT > 0) p.dashT -= dt;
  if (p.slideCd > 0) p.slideCd -= dt;
  if (p.mantleCd > 0) p.mantleCd -= dt;
  if (p.slideT > 0) p.slideT -= dt;
  p.slideDrop = lerp(p.slideDrop, p.slideT > 0 ? 0.62 : 0, Math.min(1, dt * 12));

  let ix = input.move.x, iy = input.move.y;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) { ix /= mag; iy /= mag; }
  const moving = mag > 0.08;
  // sprint: Shift on desktop, stick pushed to the rim on touch; costs stamina
  const wantSprint = moving && (input.sprint || (IS_TOUCH && mag > 0.92));
  const sprinting = wantSprint && p.stamina > 1 && iy > -0.1;
  const sPrev = p.stamina;
  if (sprinting) p.stamina = Math.max(0, p.stamina - 24 * dt);
  else p.stamina = Math.min(p.maxStamina, p.stamina + 16 * dt);
  if (Math.abs(p.stamina - sPrev) > 0.4) game.hudDirty = true;
  const speed = sprinting ? p.speedRun : p.speedWalk;

  // forward = (sin yaw, cos yaw); screen-right is the opposite of +X at yaw 0, i.e. (-cos yaw, sin yaw).
  // Both axes are relative to where the camera looks, so the stick always moves the player the way
  // the view is facing (push up = walk where you look, push right = strafe right on screen).
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  const rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  let vx = fx * iy + rx * ix;
  let vz = fz * iy + rz * ix;
  const vm = Math.hypot(vx, vz);
  if (vm > 0.0001) { vx = (vx / vm) * speed * Math.min(1, mag); vz = (vz / vm) * speed * Math.min(1, mag); }
  else { vx = 0; vz = 0; }

  if (p.dashT > 0) {
    const dsp = p.speedRun * 2.5;
    vx = p.dashDir.x * dsp;
    vz = p.dashDir.z * dsp;
  } else if (p.slideT > 0) {
    const ssp = p.speedRun * 2.15;
    vx = p.slideDir.x * ssp;
    vz = p.slideDir.z * ssp;
  }
  // climb: walk or jump into a low ledge and pull yourself up
  if (p.mantleT <= 0 && p.mantleCd <= 0 && p.slideT <= 0 && p.dashT <= 0 && moving) {
    const mt = findMantleTarget();
    if (mt && !(p.grounded && p.stamina < 8)) {
      if (p.grounded) p.stamina = Math.max(0, p.stamina - 10);
      startMantle(mt);
      return;
    }
  }

  p.pos.x += vx * dt;
  p.pos.z += vz * dt;
  resolveCollisions(p.pos, p.radius, p.y > 0.85 ? 1.05 : 0, p.y);
  p.group.position.set(p.pos.x, p.y, p.pos.z);

  // facing: aim direction while shooting, movement direction otherwise
  let targetYaw = p.yaw;
  if (camMode === 'fp' || input.firing || game.state !== 'playing') targetYaw = camYaw;
  else if (moving) targetYaw = Math.atan2(vx, vz);
  let dyaw = targetYaw - p.yaw;
  while (dyaw > Math.PI) dyaw -= TAU;
  while (dyaw < -Math.PI) dyaw += TAU;
  p.yaw += dyaw * Math.min(1, dt * 14);
  p.group.rotation.y = p.yaw;

  // walk animation
  const rate = sprinting ? 12 : 9;
  p.walkPhase += dt * rate * (moving ? Math.min(1, mag) : 0.18);
  const swing = moving ? Math.min(1, mag) * (sprinting ? 1.15 : 0.85) : 0.1;
  const s = Math.sin(p.walkPhase), c = Math.cos(p.walkPhase);
  p.parts.legL.rotation.x = s * 0.85 * swing;
  p.parts.legR.rotation.x = -s * 0.85 * swing;
  p.parts.armL.rotation.x = -s * 0.55 * swing;
  const recoil = p.recoilT > 0 ? (p.recoilT / 0.09) : 0;
  p.recoilT = Math.max(0, p.recoilT - dt);
  p.parts.armR.rotation.x = -1.35 + c * 0.08 * swing + recoil * 0.25;
  p.parts.armL.rotation.x += -1.2; // left hand supports the gun
  p.parts.armL.rotation.z = -0.35;
  p.parts.torso.rotation.y = Math.sin(p.walkPhase * 0.5) * 0.06;
  p.group.position.y = Math.abs(Math.sin(p.walkPhase)) * 0.03 * (moving ? 1 : 0.2);
}

function updateCamera(dt) {
  const lookX = input.look.x, lookY = input.look.y;
  camYaw -= lookX;
  camPitch -= lookY;
  input.look.x = 0; input.look.y = 0;
  camPitch = clamp(camPitch, -1.0, 0.62);
  const wantFov = (game.state === 'playing' && curWeapon().scope) ? 40 : 62;
  if (Math.abs(camera.fov - wantFov) > 0.4) {
    camera.fov = lerp(camera.fov, wantFov, Math.min(1, dt * 7));
    camera.updateProjectionMatrix();
  }
  document.body.classList.toggle('scoped', game.state === 'playing' && !!curWeapon().scope);
  if (viewmodel) {
    viewmodel.lookX = clamp(viewmodel.lookX - lookX * 6, -0.08, 0.08);
    viewmodel.lookY = clamp(viewmodel.lookY - lookY * 6, -0.08, 0.08);
  }

  // ---------- first person ----------
  if (camMode === 'fp') {
    const moving = Math.min(1, Math.hypot(input.move.x, input.move.y));
    const bob = Math.sin(player.walkPhase * 2) * 0.016 * moving;
    const eye = new THREE.Vector3(player.pos.x, 1.62 + player.y - (player.slideDrop || 0) + bob, player.pos.z);
    const cp0 = Math.cos(camPitch), sp0 = Math.sin(camPitch);
    const f = new THREE.Vector3(Math.sin(camYaw) * cp0, sp0, Math.cos(camYaw) * cp0);
    if (game.shake > 0.001) {
      const sh = game.shake;
      eye.x += rnd(-sh, sh) * 0.22; eye.y += rnd(-sh, sh) * 0.22; eye.z += rnd(-sh, sh) * 0.22;
      game.shake = Math.max(0, game.shake - dt * 2.2);
    }
    camera.position.copy(eye);
    camera.lookAt(eye.clone().addScaledVector(f, 12));
    return;
  }

  // ---------- third person ----------
  const target = new THREE.Vector3(player.pos.x, 1.68 + player.y - (player.slideDrop || 0), player.pos.z);
  const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
  const fwd = new THREE.Vector3(Math.sin(camYaw) * cp, sp, Math.cos(camYaw) * cp);

  // over-the-shoulder offset so the character never covers the crosshair
  const right = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
  const shoulder = 0.9;
  const aimPoint = target.clone().addScaledVector(right, shoulder);

  // pull the camera in if a wall is in the way
  let dist = camDist;
  const probe = new THREE.Vector3();
  for (let d = camDist; d > 1.2; d -= 0.25) {
    probe.copy(aimPoint).addScaledVector(fwd, -d);
    if (probe.y < 0.45 || pointBlocked(probe)) { dist = Math.max(1.2, d - 0.25); break; }
  }

  const camPos = aimPoint.clone().addScaledVector(fwd, -dist);
  camPos.y = Math.max(0.45, camPos.y);
  if (game.shake > 0.001) {
    const sh = game.shake;
    camPos.x += rnd(-sh, sh) * 0.45;
    camPos.y += rnd(-sh, sh) * 0.45;
    camPos.z += rnd(-sh, sh) * 0.45;
    game.shake = Math.max(0, game.shake - dt * 2.2);
  }
  camera.position.copy(camPos);
  camera.lookAt(aimPoint.clone().addScaledVector(fwd, 20));
}

/* ---------------- zombie update ---------------- */
function updateStatus(dt) {
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (!z.alive) continue;
    if (z.burn > 0) {
      z.burn -= dt;
      z.hp -= 13 * dt;
      if (z.hitFlash < 0.3) z.hitFlash = 0.3;
      if (z.hp <= 0) { killZombie(z, false); continue; }
      if (Math.random() < dt * 8) {
        const gp = z.group.position;
        particles.spawn(gp.x + rnd(-0.3, 0.3), gp.y + rnd(0.6, 1.6), gp.z + rnd(-0.3, 0.3), rnd(-0.4, 0.4), rnd(0.6, 1.6), rnd(-0.4, 0.4), FLAME_C, 0.12, rnd(0.25, 0.5), 1.5);
      }
    }
    if (z.stun > 0) z.stun -= dt;
  }
}

const _losFrom = new THREE.Vector3();
const _losDir = new THREE.Vector3();
function hasLineOfSight(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const d = Math.hypot(dx, dz) || 0.001;
  _losFrom.set(from.x, 1.2, from.z);
  _losDir.set(dx / d, 0, dz / d);
  return wallDistance(_losFrom, _losDir) > d - 0.5;
}

// --- health bars above damaged zombies ---
const healthBars = [];
const HB_GEO = new THREE.PlaneGeometry(1, 1);
function ensureBar(z) {
  if (z.bar) return z.bar;
  const grp = new THREE.Group();
  const bg = new THREE.Mesh(HB_GEO, new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.66, depthWrite: false }));
  bg.scale.set(1.04, 0.14, 1);
  const fill = new THREE.Mesh(HB_GEO, new THREE.MeshBasicMaterial({ color: 0x5ee06a, transparent: true, depthWrite: false }));
  fill.scale.set(1, 0.09, 1);
  fill.position.z = 0.01;
  grp.add(bg, fill);
  grp.renderOrder = 900;
  grp.visible = false;
  scene.add(grp);
  z.bar = grp;
  z.barFill = fill;
  healthBars.push(z);
  return grp;
}
function removeBar(z) {
  if (!z.bar) return;
  scene.remove(z.bar);
  z.bar = null;
}
function updateHealthBars() {
  for (let i = healthBars.length - 1; i >= 0; i--) {
    const z = healthBars[i];
    if (!z.bar) { healthBars.splice(i, 1); continue; }
    if (!z.alive || z.dead) { z.bar.visible = false; continue; }
    const pct = clamp(z.hp / z.maxHp, 0, 1);
    const show = pct < 0.999 || z.type === 'boss';
    z.bar.visible = show;
    if (!show) continue;
    const gp = z.group.position;
    const h = (z.type === 'boss' ? 2.9 : 2.35) * z.scale;
    z.bar.position.set(gp.x, gp.y + h, gp.z);
    z.bar.quaternion.copy(camera.quaternion);
    const w = (z.type === 'boss' ? 1.7 : 1.0) * z.scale;
    z.bar.scale.set(w, w * 0.9, 1);
    z.barFill.scale.set(Math.max(0.001, pct), 0.09, 1);
    z.barFill.position.x = -(1 - pct) * 0.5;
    z.barFill.material.color.setHex(pct > 0.55 ? 0x5ee06a : pct > 0.25 ? 0xe8c33a : 0xd63b3b);
  }
}

// --- acid shots from the ranged zombie ---
const acids = [];
const ACID_GEO = new THREE.SphereGeometry(0.16, 8, 6);
const ACID_MAT = new THREE.MeshBasicMaterial({ color: 0x9dff6a });
function spawnAcid(from, to) {
  const mesh = new THREE.Mesh(ACID_GEO, ACID_MAT);
  mesh.position.set(from.x, 1.35, from.z);
  scene.add(mesh);
  const dx = to.x - from.x, dz = to.z - from.z;
  const d = Math.hypot(dx, dz) || 0.001;
  acids.push({ mesh: mesh, vx: (dx / d) * 11, vz: (dz / d) * 11, vy: 2.2, life: 3.2 });
  Sfx.spit();
}
function updateAcids(dt) {
  for (let i = acids.length - 1; i >= 0; i--) {
    const a = acids[i];
    a.life -= dt;
    a.vy -= 7 * dt;
    a.mesh.position.x += a.vx * dt;
    a.mesh.position.z += a.vz * dt;
    a.mesh.position.y += a.vy * dt;
    const mp = a.mesh.position;
    let gone = a.life <= 0 || mp.y < 0.05 || pointBlocked(mp);
    if (!gone && player.alive) {
      const d = Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z);
      if (d < 0.75 && !(player.slideT > 0)) {
        takeDamage(9, mp);
        gone = true;
      }
    }
    if (gone) {
      particles.burst(new THREE.Vector3(mp.x, Math.max(0.2, mp.y), mp.z), 9,
        { color: { r: 0.55, g: 0.95, b: 0.35 }, speed: 2.4, size: 0.1, life: 0.5, up: 1.2, gravity: 8 });
      scene.remove(a.mesh);
      acids.splice(i, 1);
    }
  }
}
function clearAcids() {
  for (let i = 0; i < acids.length; i++) scene.remove(acids[i].mesh);
  acids.length = 0;
}

function updateZombies(dt) {
  const p = player;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    const g = z.group;

    if (z.dead) {
      z.deathT += dt;
      const t = Math.min(1, z.deathT / 0.55);
      g.rotation.x = lerp(0, -Math.PI / 2.1, t * t);
      if (z.deathT > 1.6) g.position.y -= dt * 0.7;
      if (z.deathT > 3.2) { removeBar(z); scene.remove(g); zombies.splice(i, 1); }
      continue;
    }

    // hit flash
    if (z.hitFlash > 0) {
      z.hitFlash = Math.max(0, z.hitFlash - dt * 4.5);
      const f = z.hitFlash;
      z.mats.forEach((m) => { m.emissive.setRGB(f * 0.9, f * 0.75, f * 0.75); });
    }

    if (z.stun > 0) {
      if (Math.random() < dt * 10) {
        particles.spawn(g.position.x + rnd(-0.3, 0.3), g.position.y + rnd(0.8, 1.7), g.position.z + rnd(-0.3, 0.3),
          rnd(-1, 1), rnd(0, 2), rnd(-1, 1), { r: 0.7, g: 0.9, b: 1 }, 0.1, 0.25, 5);
      }
      g.position.y = Math.abs(Math.sin(game.time * 28)) * 0.03;
      continue;
    }

    const dx = p.pos.x - g.position.x;
    const dz = p.pos.z - g.position.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const stopDist = 0.75 + z.radius;
    const T2 = ZTYPES[z.type] || ZTYPES.walker;

    // if a zombie cannot make progress for a few seconds, let it "find another way in"
    if (z.lastPos === undefined) { z.lastPos = { x: g.position.x, z: g.position.z }; z.stuckT = 0; z.stuckCount = 0; }
    z.stuckT += dt;
    if (z.stuckT > 2) {
      const moved = Math.hypot(g.position.x - z.lastPos.x, g.position.z - z.lastPos.z);
      if (moved < 0.4 && dist > 4 && p.alive) z.stuckCount++; else z.stuckCount = 0;
      z.lastPos.x = g.position.x; z.lastPos.z = g.position.z; z.stuckT = 0;
      if (z.stuckCount >= 2) {
        const a = Math.random() * TAU, r = rnd(9, 15);
        const np = new THREE.Vector3(p.pos.x + Math.cos(a) * r, 0, p.pos.z + Math.sin(a) * r);
        resolveCollisions(np, z.radius);
        g.position.set(np.x, 0, np.z);
        z.stuckCount = 0; z.lastPos.x = np.x; z.lastPos.z = np.z;
      }
    }

    // ---- line of sight: zombies that lose you head for where they last saw you, then wander ----
    z.losT -= dt;
    if (z.losT <= 0) {
      z.losT = 0.3 + Math.random() * 0.3;
      z.sees = dist < 24 ? hasLineOfSight(g.position, p.pos) : true;
      if (z.sees) { z.lastSeen = { x: p.pos.x, z: p.pos.z }; z.lostT = 0; }
    }
    if (!z.sees) z.lostT += dt;
    const lost = !z.sees && z.lostT > 3.2;

    // ---- per-type abilities ----
    if (T2.ranged && p.alive && z.spitCd !== undefined) {
      z.spitCd -= dt;
      if (z.spitCd <= 0 && dist < 16 && z.sees) {
        z.spitCd = 2.4 + Math.random() * 1.4;
        spawnAcid(g.position, p.pos);
        z.attackCd = 0.8;
      }
    }
    if (T2.scream && z.screamCd !== undefined && p.alive) {
      z.screamCd -= dt;
      if (z.screamCd <= 0 && dist < 15 && z.sees) {
        z.screamCd = 13 + Math.random() * 4;
        Sfx.scream();
        showToast('الصرّاخ صوّت! زومبي زيادة جايين');
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * TAU, r = rnd(1.2, 2.4);
          const np = new THREE.Vector3(g.position.x + Math.cos(a) * r, 0, g.position.z + Math.sin(a) * r);
          resolveCollisions(np, 0.5);
          createZombie('runner', np.x, np.z, 1 + (game.wave - 1) * 0.06, 1);
        }
        game.shake = Math.min(0.6, game.shake + 0.12);
      }
    }
    if (T2.leap && p.alive && z.leapT <= 0) {
      if (z.leapCd > 0) z.leapCd -= dt;
      if (z.leapCd <= 0 && dist > 3.5 && dist < 13 && z.sees) {
        z.leapCd = 2.6 + Math.random() * 1.6;
        z.leapDir = { x: dx / dist, z: dz / dist };
        z.leapTotal = 0.55;
        z.leapT = 0.55;
        Sfx.growl(z.type);
      }
    }
    if (T2.boom && p.alive && dist < 1.7 && !z.dead) {
      z.exploded = true;
      killZombie(z, false);
      explodeAt(new THREE.Vector3(g.position.x, 0.9, g.position.z), T2.boom.r, T2.boom.d);
      continue;
    }

    z.attackCd -= dt;
    let lunge = 0;
    let mvx = 0, mvz = 0;
    const spd = z.speed * (z.enraged ? 1.28 : 1);
    if (p.alive) {
      if (z.leapT > 0) {
        z.leapT -= dt;
        mvx = z.leapDir.x * spd * 3.2;
        mvz = z.leapDir.z * spd * 3.2;
        g.position.y = Math.sin(clamp(1 - z.leapT / z.leapTotal, 0, 1) * Math.PI) * 1.1;
        if (z.leapT <= 0 && dist < 1.8) { takeDamage(z.dmg, g.position); }
      } else if (T2.ranged) {
        // spitters keep their distance
        if (dist < 5.5) { mvx = (-dx / dist) * spd; mvz = (-dz / dist) * spd; }
        else if (dist > 11) { mvx = (dx / dist) * spd; mvz = (dz / dist) * spd; }
        else if (!z.sees) { mvx = (dx / dist) * spd * 0.8; mvz = (dz / dist) * spd * 0.8; }
      } else if (lost) {
        let tx = p.pos.x, tz = p.pos.z;
        if (z.lastSeen && Math.hypot(z.lastSeen.x - g.position.x, z.lastSeen.z - g.position.z) > 1.2) {
          tx = z.lastSeen.x; tz = z.lastSeen.z;
        } else {
          z.wanderT = (z.wanderT || 0) - dt;
          if (z.wanderT <= 0) { z.wanderT = 1.8 + Math.random() * 2.2; z.wanderA = Math.random() * TAU; }
          tx = g.position.x + Math.cos(z.wanderA) * 5;
          tz = g.position.z + Math.sin(z.wanderA) * 5;
        }
        const td = Math.hypot(tx - g.position.x, tz - g.position.z) || 0.001;
        mvx = ((tx - g.position.x) / td) * spd * 0.55;
        mvz = ((tz - g.position.z) / td) * spd * 0.55;
      } else if (dist > stopDist) {
        mvx = (dx / dist) * spd;
        mvz = (dz / dist) * spd;
      }
    }
    if (mvx || mvz) {
      // separation from other zombies
      for (let j = 0; j < zombies.length; j++) {
        if (j === i) continue;
        const o = zombies[j];
        if (o.dead) continue;
        const ox = g.position.x - o.group.position.x;
        const oz = g.position.z - o.group.position.z;
        const od = Math.hypot(ox, oz);
        const minD = z.radius + o.radius;
        if (od > 0.001 && od < minD) {
          const push = (minD - od) / minD;
          mvx += (ox / od) * push * spd * 1.4;
          mvz += (oz / od) * push * spd * 1.4;
        }
      }
      g.position.x += (mvx + z.stagger.x) * dt;
      g.position.z += (mvz + z.stagger.z) * dt;
      z.stagger.multiplyScalar(Math.max(0, 1 - dt * 6));
      if (!T2.ghost) resolveCollisions(g.position, z.radius);
      z.phase += dt * (2.4 + spd * 0.9);
    } else if (p.alive && dist <= stopDist && p.y < 1.9 && !T2.ranged && !T2.boom) {
      if (z.attackCd <= 0) {
        z.attackCd = z.enraged ? 0.85 : 1.15;
        lunge = 1;
        takeDamage(z.dmg * (z.enraged ? 1.25 : 1), g.position);
        if (Math.random() < 0.45) Sfx.growl(z.type);
      }
      z.phase += dt * 1.2;
    }

    // face the player
    g.rotation.y = Math.atan2(dx, dz);

    const s = Math.sin(z.phase), c = Math.cos(z.phase);
    z.parts.legL.rotation.x = s * 0.7;
    z.parts.legR.rotation.x = -s * 0.7;
    const lungeK = z.attackCd > 1.0 ? (z.attackCd - 1.0) * 3 : 0;
    z.parts.armL.rotation.x = -1.45 + s * 0.16 - lungeK * 0.5;
    z.parts.armR.rotation.x = -1.5 - s * 0.16 - lungeK * 0.5;
    z.parts.head.rotation.z = Math.sin(z.phase * 0.7) * 0.12;
    z.parts.torso.rotation.x = 0.12 + Math.sin(z.phase * 0.5) * 0.05;
    if (T2.ghost) {
      const op = 0.3 + 0.16 * (0.5 + 0.5 * Math.sin(game.time * 2.4 + z.phase));
      for (let k = 0; k < z.mats.length; k++) z.mats[k].opacity = op;
    }
    if (T2.boom) {
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 6 + z.phase);
      if (z.mats[1]) z.mats[1].emissive.setRGB(pulse * 0.35, pulse * 0.9, pulse * 0.2);
    }
    if (!(z.leapT > 0)) g.position.y = Math.abs(Math.sin(z.phase)) * 0.035;
    if (z.hp < z.maxHp || z.type === 'boss') ensureBar(z);
  }
}

/* ============================================================
   HUD / MINIMAP
   ============================================================ */
const hud = {};
function cacheHud() {
  hud.hpBar = $('healthBar'); hud.hpTxt = $('healthTxt'); hud.wave = $('waveNum');
  hud.zLeft = $('zLeft'); hud.score = $('score'); hud.mag = $('ammoMag');
  hud.res = $('ammoRes'); hud.wname = $('weaponName');
  hud.hitmark = $('hitmark'); hud.banner = $('banner'); hud.lowhp = $('lowHp'); hud.cross = $('crosshair');
  hud.mini = $('minimap');
  hud.dmgLayer = $('dmgLayer'); hud.hitDir = $('hitDir'); hud.toast = $('toast'); hud.armor = $('armorTxt'); hud.nade = $('nadeCount'); hud.credits = $('creditTxt');
  hud.stamWrap = $('stamWrap'); hud.stamBar = $('stamBar');
  hud.mctx = hud.mini.getContext('2d');
  hud.last = {};
  // pre-render the static map (buildings) once
  const base = document.createElement('canvas');
  base.width = base.height = MAP_SIZE;
  const bg = base.getContext('2d');
  const h2 = MAP_SIZE / 2, sc = (h2 - 14) / ARENA;
  bg.fillStyle = 'rgba(8,14,20,.9)';
  bg.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
  bg.fillStyle = 'rgba(96,118,140,.6)';
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const w = (b.x2 - b.x1) * sc, hh = (b.z2 - b.z1) * sc;
    if (w < 2 && hh < 2) continue;
    bg.fillRect(h2 + b.x1 * sc, h2 + b.z1 * sc, w, hh);
  }
  hud.mapBase = base;
}
function setText(el, v) { if (el && el._v !== v) { el._v = v; el.textContent = v; } }

function updateHUD() {
  const hpPct = clamp(player.hp / player.maxHp, 0, 1);
  hud.hpBar.style.width = (hpPct * 100).toFixed(1) + '%';
  hud.hpBar.style.background = hpPct > 0.55 ? 'linear-gradient(90deg,#31d07a,#8de36b)'
    : hpPct > 0.28 ? 'linear-gradient(90deg,#e8b13a,#f2d45c)'
      : 'linear-gradient(90deg,#d63b3b,#ff7a6b)';
  setText(hud.hpTxt, fmt(player.hp));
  if (hud.stamBar) {
    const sp = clamp(player.stamina / player.maxStamina, 0, 1);
    hud.stamBar.style.width = (sp * 100).toFixed(1) + '%';
    hud.stamBar.style.background = sp > 0.3 ? 'linear-gradient(90deg,#4aa8ff,#7ee0ff)' : 'linear-gradient(90deg,#d63b3b,#ff9b6b)';
    if (hud.stamWrap) hud.stamWrap.style.opacity = sp < 0.99 ? '1' : '0';
  }
  if (hud.armor) {
    setText(hud.armor, player.armor > 0 ? 'درع ' + fmt(player.armor) : '');
    hud.armor.style.display = player.armor > 0 ? '' : 'none';
  }
  if (hud.lowhp) hud.lowhp.style.opacity = hpPct <= 0.3 ? String(0.35 + (0.3 - hpPct) * 2) : '0';
  setText(hud.wave, String(game.wave));
  const left = aliveZombies() + game.spawnQueue.length;
  setText(hud.zLeft, game.waveActive ? 'باقي ' + left : 'الموجة الجاية…');
  setText(hud.score, fmt(game.score));
  setText($('lvlTxt'), 'لفل ' + PROG.level);
  const w = curWeapon();
  const melee = (w.kind === 'melee');
  setText(hud.mag, melee ? '—' : (game.reloading > 0 ? '…' : String(w.mag)));
  setText(hud.res, melee ? '' : String(w.reserve));
  setText(hud.wname, w.name + (game.reloading > 0 ? ' (بيتملي)' : ''));
  setText(hud.nade, String(player.grenades));
  if (hud.credits) setText(hud.credits, String(game.credits));
  hud.hitmark.style.opacity = game.hitmark > 0 ? '1' : '0';
  game.hudDirty = false;
}

let bannerTimer = 0;
let cgap = IS_TOUCH ? 12 : 10, lastCgap = -1;
function updateCrosshair(dt) {
  const base = IS_TOUCH ? 12 : 10;
  cgap = lerp(cgap, base, Math.min(1, dt * 9));
  if (hud.cross && Math.abs(cgap - lastCgap) > 0.2) {
    hud.cross.style.setProperty('--gap', cgap.toFixed(1) + 'px');
    lastCgap = cgap;
  }
}
function showBanner(title, sub) {
  hud.banner.innerHTML = title + (sub ? '<small>' + sub + '</small>' : '');
  hud.banner.classList.add('show');
  bannerTimer = 2.2;
}

const MAP_SIZE = 236;
function drawMinimap() {
  const g = hud.mctx, S = MAP_SIZE, half = S / 2;
  const scale = (half - 14) / ARENA;
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath(); g.arc(half, half, half - 2, 0, TAU); g.clip();
  if (hud.mapBase) g.drawImage(hud.mapBase, 0, 0);
  else { g.fillStyle = 'rgba(8,14,20,.9)'; g.fillRect(0, 0, S, S); }

  // pickups
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    g.fillStyle = p.type === 'ammo' ? '#ffd166' : (p.type === 'armor' ? '#7ec8ff' : '#6ee7a0');
    g.beginPath();
    g.arc(half + p.mesh.position.x * scale, half + p.mesh.position.z * scale, 3, 0, TAU);
    g.fill();
  }

  // zombies
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const TZ = ZTYPES[z.type] || ZTYPES.walker;
    g.fillStyle = TZ.col || '#ff4d4d';
    const r = z.type === 'boss' ? 5 : (z.type === 'brute' || z.type === 'armored') ? 4 : 3;
    g.beginPath();
    g.arc(half + z.group.position.x * scale, half + z.group.position.z * scale, r, 0, TAU);
    g.fill();
  }

  // player arrow
  const px = half + player.pos.x * scale, pz = half + player.pos.z * scale;
  g.save();
  g.translate(px, pz);
  g.rotate(-player.yaw + Math.PI);
  g.fillStyle = '#7ee0ff';
  g.beginPath();
  g.moveTo(0, -7); g.lineTo(5, 6); g.lineTo(0, 3); g.lineTo(-5, 6);
  g.closePath(); g.fill();
  g.restore();
  g.restore();

  // view cone
  g.save();
  g.translate(px, pz);
  g.rotate(-player.yaw + Math.PI);
  const grd = g.createRadialGradient(0, 0, 2, 0, 0, 46);
  grd.addColorStop(0, 'rgba(126,224,255,.30)');
  grd.addColorStop(1, 'rgba(126,224,255,0)');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 46, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); g.closePath(); g.fill();
  g.restore();
}

/* ============================================================
   INPUT
   ============================================================ */
const input = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, firing: false, firePressed: false, fireHold: false, sprint: false, keys: {} };
const SENS_DESKTOP = 0.0023;
const SENS_TOUCH = 0.0055;
let sensMul = 1;              // من شريط الحساسية في الإعدادات
let lastTapT = -9;            // آخر دبل-تاب على منطقة التصويب
let lastLookTouch = -99;      // آخر لحظة المستخدم حرّك الكاميرا بصباعه

function addLook(dx, dy, sens) {
  // dx > 0 means the finger/mouse moved right. updateCamera does camYaw -= lookX, and because the
  // forward vector is (sin yaw, ., cos yaw), a smaller yaw swings the view toward screen-right.
  // So look.x must carry the raw drag direction (no negation) for "drag right -> turn right".
  input.look.x += dx * sens;
  input.look.y += dy * sens;   // drag down -> pitch down (normal shooter behaviour)
}

// touch look: small finger moves stay fine (precise aim), fast flicks turn quickly
function addLookTouch(dx, dy) {
  const mag = Math.hypot(dx, dy);
  const accel = 0.55 + 0.65 * Math.min(1, mag / 10);
  const s = SENS_TOUCH * sensMul * accel;
  input.look.x += dx * s;
  input.look.y += dy * s;
}

function setSens(v) {
  sensMul = clamp(v, 0.4, 2);
  CFG.sens = sensMul;
  try { localStorage.setItem('zombie3d_sens', String(sensMul)); } catch (e) { }
  const pct = Math.round(sensMul * 100) + '%';
  document.querySelectorAll('.sensRange').forEach((r) => { r.value = String(Math.round(sensMul * 100)); });
  document.querySelectorAll('.sensVal').forEach((el) => { el.textContent = pct; });
}

function setupInput() {
  const canvas = renderer.domElement;

  // ---- keyboard ----
  window.addEventListener('keydown', (e) => {
    input.keys[e.code] = true;
    if (e.code === 'Escape') {
      if (game.state === 'playing') pauseGame();
      else if (game.state === 'paused') resumeGame();
    }
    if (game.state !== 'playing') return;
    if (e.code === 'KeyR') startReload();
    if (e.code === 'Digit1') switchWeapon(0);
    if (e.code === 'Digit2') switchWeapon(1);
    if (e.code === 'Digit3') switchWeapon(2);
    if (e.code === 'Digit4') switchWeapon(3);
    if (e.code === 'Digit5') switchWeapon(4);
    if (e.code === 'Digit6') switchWeapon(5);
    if (e.code === 'Digit7') switchWeapon(6);
    if (e.code === 'Digit8') switchWeapon(7);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = true;
    if (e.code === 'KeyV') setCamMode(camMode === 'fp' ? 'tp' : 'fp');
    if (e.code === 'KeyM') toggleBigMap();
    if (e.code === 'KeyG') throwGrenade();
    if (e.code === 'Space') { e.preventDefault(); doJump(); }
    if (e.code === 'KeyQ') doDash();
    if (e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'KeyC') { e.preventDefault(); doSlide(); }
    if (e.code === 'KeyE') toggleNearestDoor();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    input.keys[e.code] = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.sprint = false;
  });

  // ---- desktop mouse look (pointer lock) ----
  canvas.addEventListener('mousedown', (e) => {
    if (IS_TOUCH) return;
    if (game.state !== 'playing') return;
    if (document.pointerLockElement !== canvas) { requestLock(); }
    if (e.button === 0) { input.firing = true; input.firePressed = true; }
  });
  window.addEventListener('mouseup', () => { input.firing = false; });
  document.addEventListener('mousemove', (e) => {
    if (game.state !== 'playing') return;
    if (document.pointerLockElement === canvas) addLook(e.movementX || 0, e.movementY || 0, SENS_DESKTOP);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // losing the mouse lock (Esc, alt-tab, clicking away) pauses instead of leaving the player defenceless
  document.addEventListener('pointerlockchange', () => {
    if (IS_TOUCH) return;
    if (!document.pointerLockElement && game.state === 'playing') pauseGame();
  });

  // ---- touch controls ----
  const layer = $('touchLayer');
  const stickBase = $('stickBase');
  const stickThumb = $('stickThumb');
  let stickId = null, lookId = null, fireId = null, stickOrigin = { x: 0, y: 0 }, lookLast = { x: 0, y: 0 };
  const STICK_R = 52;

  function showStick(x, y) {
    stickBase.style.left = x + 'px';
    stickBase.style.top = y + 'px';
    stickBase.classList.add('on');
    stickThumb.style.transform = 'translate(-50%,-50%)';
  }
  function hideStick() { stickBase.classList.remove('on'); }

  // pointer capture keeps the drag alive even when the finger slides over a button
  function grab(id) { try { layer.setPointerCapture(id); } catch (err) { } }
  const STICK_ZONE = 0.44;   // left share of the screen starts the joystick, everything else aims

  layer.addEventListener('pointerdown', (e) => {
    if (game.state !== 'playing') return;
    const tgt = e.target;
    // the fire button doubles as an aim surface: pressing shoots, dragging from it turns the camera
    if (tgt && tgt.id === 'btnFire') {
      if (fireId !== null) return;
      fireId = e.pointerId;
      grab(e.pointerId);
      lookLast = { x: e.clientX, y: e.clientY };
      input.firing = true; input.firePressed = true; input.fireHold = true;
      fireBtn.classList.add('down');
      return;
    }
    if (tgt && tgt.id === 'btnNade') { throwGrenade(); return; }
    if (tgt && tgt.id === 'btnJump') { doJump(); return; }
    if (tgt && tgt.id === 'btnSlide') { doSlide(); return; }
    if (tgt && tgt.id === 'btnDoor') { toggleNearestDoor(); return; }
    if (tgt && tgt.id === 'btnReload') { startReload(); return; }
    if (tgt && tgt.id === 'btnSwap') {
      for (let k = 1; k <= WEAPONS.length; k++) {
        const n = (player.weapon + k) % WEAPONS.length;
        if (player.unlocked[n]) { switchWeapon(n); break; }
      }
      return;
    }
    const inStickZone = e.clientX < window.innerWidth * STICK_ZONE;
    if (inStickZone && stickId === null) {
      stickId = e.pointerId;
      grab(e.pointerId);
      stickOrigin = { x: e.clientX, y: e.clientY };
      showStick(e.clientX, e.clientY);
      input.move.x = 0; input.move.y = 0;
    } else if (!inStickZone && lookId === null) {
      lookId = e.pointerId;
      grab(e.pointerId);
      lookLast = { x: e.clientX, y: e.clientY };
      // double tap on the aim area rolls
      if (game.time - (lastTapT || -9) < 0.3) doDash();
      lastTapT = game.time;
    }
  });
  layer.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - stickOrigin.x;
      let dy = e.clientY - stickOrigin.y;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) { dx = (dx / d) * STICK_R; dy = (dy / d) * STICK_R; }
      stickThumb.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      const mag = Math.hypot(dx, dy);
      const dead = 7;
      let m = mag <= dead ? 0 : (mag - dead) / (STICK_R - dead);
      m = m * m * (3 - 2 * m);            // smoothstep: fine near the centre, full speed at the rim
      if (mag > 0.001 && m > 0) {
        input.move.x = (dx / mag) * m;
        input.move.y = -(dy / mag) * m;
      } else {
        input.move.x = 0; input.move.y = 0;
      }
    } else if (e.pointerId === lookId || e.pointerId === fireId) {
      const dx = e.clientX - lookLast.x, dy = e.clientY - lookLast.y;
      lookLast = { x: e.clientX, y: e.clientY };
      if (dx || dy) { addLookTouch(dx, dy); lastLookTouch = game.time; }
    }
  });
  function endPointer(e) {
    if (e.pointerId === stickId) {
      stickId = null; input.move.x = 0; input.move.y = 0; hideStick();
    }
    if (e.pointerId === lookId) lookId = null;
    if (e.pointerId === fireId) {
      fireId = null;
      input.firing = false; input.fireHold = false;
      if (fireBtn) fireBtn.classList.remove('down');
    }
  }
  layer.addEventListener('pointerup', endPointer);
  layer.addEventListener('pointercancel', endPointer);
  layer.addEventListener('lostpointercapture', endPointer);

  const fireBtn = $('btnFire'), reloadBtn = $('btnReload'), swapBtn = $('btnSwap');
  [fireBtn, reloadBtn, swapBtn].forEach((b) => { b.style.pointerEvents = 'auto'; });
  const camBtn = $('btnCam');
  if (camBtn) camBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); setCamMode(camMode === 'fp' ? 'tp' : 'fp'); });
  document.querySelectorAll('.segbtn[data-cam]').forEach((b) => {
    b.addEventListener('click', () => setCamMode(b.dataset.cam));
  });
  const pauseBtn = $('btnPause');
  if (pauseBtn) pauseBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pauseGame(); });
}

function readKeyboard() {
  const k = input.keys;
  let x = 0, y = 0;
  if (k['KeyW'] || k['ArrowUp']) y += 1;
  if (k['KeyS'] || k['ArrowDown']) y -= 1;
  if (k['KeyD'] || k['ArrowRight']) x += 1;
  if (k['KeyA'] || k['ArrowLeft']) x -= 1;
  if (x || y) { input.move.x = x; input.move.y = y; }
  else if (!IS_TOUCH) { input.move.x = 0; input.move.y = 0; }
}

function setCamMode(m) {
  camMode = (m === 'tp') ? 'tp' : 'fp';
  try { localStorage.setItem('zombie3d_cam', camMode); } catch (e) { }
  document.querySelectorAll('.segbtn[data-cam]').forEach((b) => {
    if (b.dataset && b.dataset.cam) b.classList.toggle('on', b.dataset.cam === camMode);
  });
  applyCamVisibility();
}

function applyCamVisibility() {
  const inGame = (game.state === 'playing' || game.state === 'paused' || game.state === 'over');
  if (player.group) player.group.visible = !(camMode === 'fp' && inGame);
  if (viewmodel) viewmodel.group.visible = (camMode === 'fp' && game.state === 'playing');
}

function requestLock() {
  const canvas = renderer.domElement;
  if (IS_TOUCH) return;
  if (canvas.requestPointerLock) { try { canvas.requestPointerLock(); } catch (e) { /* ignore */ } }
}

/* ---------------- aim assist (touch) ---------------- */
function aimAssist(dt) {
  if (!IS_TOUCH || !input.firing) return;
  if (game.time - lastLookTouch < 0.3) return;   // never fight the player's own aim
  let best = null, bestScore = 1e9;
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    const dx = z.group.position.x - player.pos.x;
    const dz = z.group.position.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 26) continue;
    let ang = Math.atan2(dx, dz) - camYaw;
    while (ang > Math.PI) ang -= TAU;
    while (ang < -Math.PI) ang += TAU;
    if (Math.abs(ang) > 0.42) continue;
    const score = Math.abs(ang) * 10 + d * 0.12;
    if (score < bestScore) { bestScore = score; best = { z: z, ang: ang, d: d, dx: dx, dz: dz }; }
  }
  if (best) {
    const targetPitch = Math.atan2(1.5 * best.z.scale - 1.55, Math.max(1, best.d));
    camYaw += best.ang * Math.min(1, dt * 2.2);
    camPitch = lerp(camPitch, targetPitch, Math.min(1, dt * 1.6));
  }
}


/* ============================================================
   v12: SETTINGS, STATS, ACHIEVEMENTS, DAMAGE NUMBERS, BIG MAP
   ============================================================ */
const CFG = { sens: 1, vol: 0.55, quality: 'high', dmgNums: true, btnSize: 'normal', hand: 'right', character: 'soldier', map: 'city', music: true, announcer: true };
const MAPS = { city: 'الشارع', hospital: 'المستشفى', metro: 'المترو' };
const CHARS = {
  soldier: { name: 'جندي', hp: 100, walk: 4.1, run: 6.3, dmg: 1, reload: 1, desc: 'متوازن' },
  scout: { name: 'سريع', hp: 80, walk: 4.9, run: 7.4, dmg: 0.92, reload: 0.8, desc: 'أسرع وأخف' },
  tank: { name: 'ثقيل', hp: 135, walk: 3.5, run: 5.4, dmg: 1.15, reload: 1.15, desc: 'صحة وضرر أعلى' }
};
function loadCfg() {
  try {
    const raw = localStorage.getItem('zombie3d_cfg');
    if (raw) {
      const o = JSON.parse(raw) || {};
      Object.keys(CFG).forEach((k) => { if (o[k] !== undefined) CFG[k] = o[k]; });
    }
  } catch (e) { }
}
function saveCfg() { try { localStorage.setItem('zombie3d_cfg', JSON.stringify(CFG)); } catch (e) { } }

const STORE = { kills: 0, headshots: 0, bosses: 0, waves: 0, games: 0, bestScore: 0, bestWave: 0 };
const PROG = { xp: 0, level: 1, coins: 0, perms: { dmg: 0, hp: 0, reload: 0, nade: 0, speed: 0, jump: 0, slide: 0 } };
const PERMS = [
  { id: 'dmg', name: 'ضرر أعلى', desc: '+4% ضرر لكل مستوى', base: 60, max: 10 },
  { id: 'hp', name: 'صحة أعلى', desc: '+8 صحة لكل مستوى', base: 50, max: 10 },
  { id: 'reload', name: 'تلقيم أسرع', desc: '-4% وقت التلقيم', base: 55, max: 8 },
  { id: 'nade', name: 'قنابل زيادة', desc: '+1 قنبلة كل مستويين', base: 70, max: 6 },
  { id: 'speed', name: 'سرعة أعلى', desc: '+2% سرعة حركة', base: 45, max: 8 },
  { id: 'jump', name: 'بوت قفز', desc: '+8% قوة القفز', base: 55, max: 8 },
  { id: 'slide', name: 'زحلقة أطول', desc: '+10% مدة الزحلقة', base: 55, max: 8 }
];
function xpNeed(l) { return 120 + (l - 1) * 70; }
function loadProg() {
  try {
    const raw = localStorage.getItem('zombie3d_prog');
    if (!raw) return;
    const o = JSON.parse(raw);
    if (o && typeof o === 'object') {
      PROG.xp = o.xp || 0; PROG.level = Math.max(1, o.level || 1); PROG.coins = o.coins || 0;
      if (o.perms) PERMS.forEach((u) => { PROG.perms[u.id] = Math.max(0, Math.min(u.max, o.perms[u.id] || 0)); });
    }
  } catch (e) { }
}
function saveProg() { try { localStorage.setItem('zombie3d_prog', JSON.stringify(PROG)); } catch (e) { } }
function permCost(u) { return Math.round(u.base * (1 + 0.6 * PROG.perms[u.id])); }
function addXP(n) {
  PROG.xp += n;
  let ups = 0;
  while (PROG.xp >= xpNeed(PROG.level)) {
    PROG.xp -= xpNeed(PROG.level);
    PROG.level++;
    PROG.coins += 30;
    ups++;
  }
  if (ups > 0) {
    showBanner('لفل ' + PROG.level, '+30 عملة');
    announce('مستوى جديد');
    Sfx.levelUp();
  }
  saveProg();
  game.hudDirty = true;
  return ups;
}
function renderShop() {
  const list = $('shopList');
  const stats = $('shopStats');
  if (!list) return;
  if (stats) stats.textContent = 'لفل ' + PROG.level + ' — ' + PROG.xp + '/' + xpNeed(PROG.level) + ' خبرة — ' + PROG.coins + ' عملة';
  list.innerHTML = '';
  list.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin:8px 0 4px';
  PERMS.forEach((u) => {
    const lvl = PROG.perms[u.id];
    const cost = permCost(u);
    const row = document.createElement('div');
    row.className = 'wrow';
    row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:right;padding:10px 12px';
    const maxed = lvl >= u.max;
    const info = document.createElement('div');
    info.style.cssText = 'flex:1 1 auto;min-width:0';
    info.innerHTML = '<b>' + u.name + '</b> <span style="opacity:.7;font-size:12px">لفل ' + lvl + '/' + u.max + '</span>' +
      '<div style="opacity:.62;font-size:12px;margin-top:3px">' + u.desc + '</div>';
    row.appendChild(info);
    const btn = document.createElement('button');
    btn.className = 'btn ghost';
    btn.style.cssText = 'width:auto;flex:0 0 auto;padding:6px 12px;font-size:13px;min-width:92px';
    btn.textContent = maxed ? 'وصل للحد' : (cost + ' عملة');
    btn.disabled = maxed || PROG.coins < cost;
    btn.addEventListener('click', () => {
      if (maxed || PROG.coins < cost) return;
      PROG.coins -= cost;
      PROG.perms[u.id]++;
      saveProg(); renderShop(); Sfx.buy();
      showToast('اتطوّر: ' + u.name);
    });
    row.appendChild(btn);
    list.appendChild(row);
  });
}
const CARDS = [
  { id: 'fast', name: 'نيران سريعة', desc: 'تلقيم أسرع 25%', apply: () => { player.reloadMul *= 0.75; } },
  { id: 'power', name: 'ضربة قوية', desc: 'ضرر +18%', apply: () => { player.dmgMul *= 1.18; } },
  { id: 'tough', name: 'جسم صلب', desc: 'صحة +25', apply: () => { player.maxHp += 25; player.hp = player.maxHp; } },
  { id: 'light', name: 'خطوة خفيفة', desc: 'سرعة +12%', apply: () => { player.speedWalk *= 1.12; player.speedRun *= 1.12; } },
  { id: 'pocket', name: 'جيب واسع', desc: 'قنابل +2', apply: () => { player.maxGrenades += 2; player.grenades = player.maxGrenades; } },
  { id: 'vest', name: 'درع إضافي', desc: 'تبدأ بسترة كاملة', apply: () => { player.armor = player.maxArmor; } },
  { id: 'energy', name: 'طاقة زيادة', desc: 'طاقة الجري +40%', apply: () => { player.maxStamina *= 1.4; player.stamina = player.maxStamina; } },
  { id: 'vampire', name: 'مصّاص', desc: 'كل قتيل يرجّعلك 3 صحة', apply: () => { } }
];
let cardOffers = [];
function rollCards() {
  const pool = CARDS.slice();
  cardOffers = [];
  for (let i = 0; i < 3 && pool.length; i++) cardOffers.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
}
function showCards() {
  const scr = $('cardScreen'), list = $('cardList');
  if (!scr || !list) { startGame(); return; }
  rollCards();
  list.innerHTML = '';
  cardOffers.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'btn ghost';
    b.style.cssText = 'width:100%;text-align:right;padding:14px';
    b.innerHTML = '<b>' + c.name + '</b><div style="opacity:.7;font-size:13px;margin-top:4px">' + c.desc + '</div>';
    b.addEventListener('click', () => {
      game.card = c;
      scr.classList.add('hidden');
      startGame();
    });
    list.appendChild(b);
  });
  scr.classList.remove('hidden');
}
function applyCard() {
  if (game.card && game.card.apply) game.card.apply();
}

/* ---------------- daily challenges ---------------- */
const DAILY_POOL = [
  { id: 'kills', ev: 'kill', base: 30, step: 6, text: (t) => 'اقتل ' + t + ' زومبي' },
  { id: 'wave', ev: 'wave', base: 4, step: 1, text: (t) => 'اوصل للموجة ' + t },
  { id: 'heads', ev: 'head', base: 10, step: 2, text: (t) => 'ضربات رأس ' + t },
  { id: 'boss', ev: 'boss', base: 1, step: 0, text: (t) => 'اقتل ' + t + ' زعيم' },
  { id: 'nade', ev: 'nade', base: 5, step: 1, text: (t) => 'ارمي ' + t + ' قنابل' }
];
const DAILY = { date: '', items: [] };
function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
function loadDaily() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('zombie3d_daily') || 'null'); } catch (e) { }
  const key = todayKey();
  if (saved && saved.date === key && saved.items && saved.items.length) {
    DAILY.date = saved.date; DAILY.items = saved.items;
    return;
  }
  // new day: pick 3 challenges with a date-seeded shuffle
  const seed = key.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const pool = DAILY_POOL.slice();
  const picked = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const idx = (seed * (i + 3)) % pool.length;
    const c = pool.splice(idx, 1)[0];
    const target = c.base + c.step * ((seed + i) % 3);
    picked.push({ id: c.id, ev: c.ev, target: Math.max(1, target), progress: 0, done: false, text: c.text(Math.max(1, target)) });
  }
  DAILY.date = key; DAILY.items = picked;
  saveDaily();
}
function saveDaily() { try { localStorage.setItem('zombie3d_daily', JSON.stringify(DAILY)); } catch (e) { } }
function bumpDaily(ev, n) {
  if (!DAILY.items || !DAILY.items.length) return;
  let changed = false;
  DAILY.items.forEach((it) => {
    if (it.done || it.ev !== ev) return;
    it.progress = Math.min(it.target, it.progress + (n || 1));
    if (it.progress >= it.target) {
      it.done = true;
      PROG.coins += 40;
      showToast('تحدي اليوم خلص: +40 عملة');
      Sfx.levelUp();
      changed = true;
    }
    changed = true;
  });
  if (changed) { saveDaily(); saveProg(); renderDaily(); }
}
function renderDaily() {
  const list = $('dailyList');
  if (!list) return;
  list.innerHTML = '';
  DAILY.items.forEach((it) => {
    const row = document.createElement('div');
    row.className = 'wrow';
    row.style.cssText = 'display:block;padding:10px 12px;text-align:right';
    const pct = Math.round((it.progress / it.target) * 100);
    row.innerHTML = '<b>' + it.text + '</b>' +
      '<div style="height:6px;border-radius:4px;background:rgba(255,255,255,.14);margin:8px 0 4px;overflow:hidden">' +
      '<div style="height:100%;width:' + pct + '%;background:' + (it.done ? '#5ee06a' : '#7ee0ff') + '"></div></div>' +
      '<div style="font-size:12px;opacity:.75">' + it.progress + ' من ' + it.target + (it.done ? ' — خلص ✓' : '') + '</div>';
    list.appendChild(row);
  });
  const sub = $('dailySub');
  if (sub) sub.textContent = '3 تحديات بتتغيّر كل يوم — كل واحد بيدّي 40 عملة';
}
function setupDaily() {
  const scr = $('dailyScreen');
  if (!scr) return;
  const open = () => { renderDaily(); scr.classList.remove('hidden'); };
  const close = () => scr.classList.add('hidden');
  const b = $('btnDailyStart'); if (b) b.addEventListener('click', open);
  const back = $('btnDailyBack'); if (back) back.addEventListener('click', close);
}

function setupShop() {
  const scr = $('shopScreen');
  if (!scr) return;
  const open = () => { renderShop(); scr.classList.remove('hidden'); };
  const close = () => scr.classList.add('hidden');
  ['btnShopStart', 'btnShopPause'].forEach((id) => { const b = $(id); if (b) b.addEventListener('click', open); });
  const back = $('btnShopBack'); if (back) back.addEventListener('click', close);
}

function loadStore() {
  try {
    const raw = localStorage.getItem('zombie3d_stats');
    if (raw) {
      const o = JSON.parse(raw) || {};
      Object.keys(STORE).forEach((k) => { if (typeof o[k] === 'number') STORE[k] = o[k]; });
    }
  } catch (e) { }
}
function saveStore() { try { localStorage.setItem('zombie3d_stats', JSON.stringify(STORE)); } catch (e) { } }

const BEST_W = {};
WEAPONS.forEach((w) => { BEST_W[w.id] = 0; });   // best kills in one run, every weapon
function loadBestW() {
  try {
    const o = JSON.parse(localStorage.getItem('zombie3d_bestw') || '{}') || {};
    Object.keys(BEST_W).forEach((k) => { if (typeof o[k] === 'number') BEST_W[k] = o[k]; });
  } catch (e) { }
}
function saveBestW() { try { localStorage.setItem('zombie3d_bestw', JSON.stringify(BEST_W)); } catch (e) { } }

const TOPN = 10;
let TOP = [];
function loadTop() {
  try {
    const a = JSON.parse(localStorage.getItem('zombie3d_top') || '[]');
    if (Array.isArray(a)) TOP = a.filter((r) => r && typeof r.score === 'number').slice(0, TOPN);
  } catch (e) { TOP = []; }
}
function saveTop() { try { localStorage.setItem('zombie3d_top', JSON.stringify(TOP.slice(0, TOPN))); } catch (e) { } }

let FX_MUL = 1;
function applyCfg() {
  Sfx.setVolume(CFG.vol);
  setSens(CFG.sens);
  const saver = CFG.quality === 'low';
  FX_MUL = saver ? 0.45 : 1;
  document.body.classList.toggle('saver', saver);
  if (ENV && ENV.rain) ENV.rain.visible = !saver;   // no rain in battery mode
  document.body.classList.toggle('btn-big', CFG.btnSize === 'big');
  document.body.classList.toggle('hand-left', CFG.hand === 'left');
  if (renderer) {
    onResize();
  }
  syncCfgUI();
}
function syncCfgUI() {
  const sp = Math.round(CFG.sens * 100), vp = Math.round(CFG.vol * 100);
  document.querySelectorAll('.sensRange').forEach((r) => { r.value = String(sp); });
  document.querySelectorAll('.sensVal').forEach((e) => { e.textContent = sp + '%'; });
  document.querySelectorAll('.volRange').forEach((r) => { r.value = String(vp); });
  document.querySelectorAll('.volVal').forEach((e) => { e.textContent = vp + '%'; });
  const mark = (sel, val, key) => document.querySelectorAll(sel).forEach((b) => b.classList.toggle('on', b.dataset[key] === val));
  mark('.segbtn[data-q]', CFG.quality, 'q');
  mark('.segbtn[data-dn]', CFG.dmgNums ? 'on' : 'off', 'dn');
  mark('.segbtn[data-bs]', CFG.btnSize, 'bs');
  mark('.segbtn[data-hd]', CFG.hand, 'hd');
}
function setQuality(q) {
  CFG.quality = (q === 'low') ? 'low' : 'high';
  applyCfg(); saveCfg();
}

/* ---------------- damage numbers ---------------- */
const dmgNums = [];
const _dv = new THREE.Vector3();
function popDamage(pos, value, crit) {
  if (!CFG.dmgNums || !hud.dmgLayer) return;
  if (dmgNums.length > 24) { const old = dmgNums.shift(); if (old.el.parentNode) old.el.parentNode.removeChild(old.el); }
  const el = document.createElement('div');
  el.className = 'dmgnum' + (crit ? ' crit' : '');
  el.textContent = String(Math.max(1, Math.round(value)));
  hud.dmgLayer.appendChild(el);
  dmgNums.push({ el: el, pos: new THREE.Vector3(pos.x, pos.y + 0.3, pos.z), t: 0, dx: rnd(-0.3, 0.3) });
}
function updateDamageNumbers(dt) {
  for (let i = dmgNums.length - 1; i >= 0; i--) {
    const d = dmgNums[i];
    d.t += dt;
    if (d.t > 0.85) { if (d.el.parentNode) d.el.parentNode.removeChild(d.el); dmgNums.splice(i, 1); continue; }
    _dv.copy(d.pos); _dv.y += d.t * 1.3; _dv.x += d.dx * d.t;
    _dv.project(camera);
    if (_dv.z > 1) { d.el.style.opacity = '0'; continue; }
    const x = (_dv.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-_dv.y * 0.5 + 0.5) * window.innerHeight;
    const sc = 1 + d.t * 0.22;
    d.el.style.transform = 'translate(-50%,-50%) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) scale(' + sc.toFixed(2) + ')';
    d.el.style.opacity = String(Math.max(0, 1 - Math.pow(d.t / 0.85, 2)));
  }
}
function clearDamageNumbers() {
  for (let i = 0; i < dmgNums.length; i++) if (dmgNums[i].el.parentNode) dmgNums[i].el.parentNode.removeChild(dmgNums[i].el);
  dmgNums.length = 0;
}

/* ---------------- hit direction ---------------- */
const hitArcs = [];
function showHitDir(fromPos) {
  if (!hud.hitDir || !fromPos) return;
  const dx = fromPos.x - player.pos.x, dz = fromPos.z - player.pos.z;
  if (!dx && !dz) return;
  let ang = Math.atan2(dx, dz) - camYaw;
  while (ang > Math.PI) ang -= TAU;
  while (ang < -Math.PI) ang += TAU;
  const el = document.createElement('div');
  el.className = 'hitarc';
  el.appendChild(document.createElement('i'));
  el.style.transform = 'rotate(' + (-ang * 180 / Math.PI).toFixed(1) + 'deg)';
  hud.hitDir.appendChild(el);
  hitArcs.push({ el: el, t: 0 });
  requestAnimationFrame(() => { el.style.opacity = '1'; });
}
function updateHitArcs(dt) {
  for (let i = hitArcs.length - 1; i >= 0; i--) {
    const a = hitArcs[i];
    a.t += dt;
    if (a.t > 0.75) a.el.style.opacity = '0';
    if (a.t > 1.1) { if (a.el.parentNode) a.el.parentNode.removeChild(a.el); hitArcs.splice(i, 1); }
  }
}
function clearHitArcs() {
  for (let i = 0; i < hitArcs.length; i++) if (hitArcs[i].el.parentNode) hitArcs[i].el.parentNode.removeChild(hitArcs[i].el);
  hitArcs.length = 0;
}

/* ---------------- toast ---------------- */
let toastT = 0;
function showToast(msg) {
  if (!hud.toast) return;
  hud.toast.textContent = msg;
  hud.toast.classList.add('show');
  toastT = 2.8;
}

/* ---------------- achievements ---------------- */
const ACHS = [
  { id: 'wave1', ic: '🌊', nm: 'أول موجة', ds: 'خلصت الموجة الأولى', test: () => STORE.waves >= 1 },
  { id: 'k50', ic: '💀', nm: '50 قتيل في جلسة', ds: 'قتلت 50 زومبي في جلسة واحدة', test: () => game.kills >= 50 },
  { id: 'k1000', ic: '☠️', nm: 'ألف زومبي', ds: 'قتلت 1000 زومبي على مدار اللعب', test: () => STORE.kills >= 1000 },
  { id: 'head25', ic: '🎯', nm: 'قناص', ds: '25 هيدشوت', test: () => STORE.headshots >= 25 },
  { id: 'boss1', ic: '👑', nm: 'قاتل الزعماء', ds: 'قتلت بوس', test: () => STORE.bosses >= 1 },
  { id: 'wave5', ic: '🔥', nm: 'الموجة الخامسة', ds: 'وصلت للموجة 5', test: () => game.wave >= 5 },
  { id: 'wave10', ic: '🏆', nm: 'الموجة العاشرة', ds: 'وصلت للموجة 10', test: () => game.wave >= 10 },
  { id: 'score5k', ic: '⭐', nm: '5000 نقطة', ds: 'جمعت 5000 نقطة في جلسة', test: () => game.score >= 5000 },
  { id: 'streak20', ic: '⚡', nm: '20 على التوالي', ds: '20 قتلة ورا بعض', test: () => game.streakBest >= 20 },
  { id: 'games10', ic: '🕹️', nm: 'مدمن اللعبة', ds: 'لعبت 10 جلسات', test: () => STORE.games >= 10 }
];
let ACH_ON = {};
function loadAch() {
  try { const o = JSON.parse(localStorage.getItem('zombie3d_ach') || '{}'); ACH_ON = (o && typeof o === 'object') ? o : {}; } catch (e) { ACH_ON = {}; }
}
function saveAch() { try { localStorage.setItem('zombie3d_ach', JSON.stringify(ACH_ON)); } catch (e) { } }
function checkAch() {
  let changed = false;
  for (let i = 0; i < ACHS.length; i++) {
    const a = ACHS[i];
    if (ACH_ON[a.id]) continue;
    let ok = false;
    try { ok = !!a.test(); } catch (e) { ok = false; }
    if (ok) { ACH_ON[a.id] = 1; changed = true; showToast('إنجاز جديد: ' + a.nm); Sfx.pickup(); }
  }
  if (changed) { saveAch(); renderAch(); }
}
function renderAch() {
  const box = $('achList');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 0; i < ACHS.length; i++) {
    const a = ACHS[i];
    const d = document.createElement('div');
    d.className = 'ach' + (ACH_ON[a.id] ? ' on' : '');
    const ic = document.createElement('span'); ic.className = 'mk'; ic.textContent = ACH_ON[a.id] ? '✓' : '○';
    const tx = document.createElement('span');
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = a.nm;
    const br = document.createElement('br');
    const ds = document.createElement('span'); ds.className = 'ds'; ds.textContent = a.ds;
    tx.appendChild(nm); tx.appendChild(br); tx.appendChild(ds);
    d.appendChild(ic); d.appendChild(tx);
    box.appendChild(d);
  }
}

/* ---------------- big map ---------------- */
let bigMapT = 0, bigMapTick = 0;
function drawBigMap() {
  const c = $('bigMapCanvas');
  if (!c || !hud.mapBase) return;
  const g = c.getContext('2d'), S = c.width, half = S / 2;
  const scale = (half - 18) / ARENA;
  g.clearRect(0, 0, S, S);
  g.save();
  g.beginPath(); g.arc(half, half, half - 3, 0, TAU); g.clip();
  g.fillStyle = '#0c1520'; g.fillRect(0, 0, S, S);
  // floor grid
  g.strokeStyle = 'rgba(90,130,170,.16)'; g.lineWidth = 1;
  for (let k = -3; k <= 3; k++) {
    const o = half + (k * ARENA / 3.2) * scale;
    g.beginPath(); g.moveTo(o, 10); g.lineTo(o, S - 10); g.stroke();
    g.beginPath(); g.moveTo(10, o); g.lineTo(S - 10, o); g.stroke();
  }
  // buildings
  g.fillStyle = 'rgba(120,152,186,.85)';
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const w = (b.x2 - b.x1) * scale, hh = (b.z2 - b.z1) * scale;
    if (w < 1.5 && hh < 1.5) continue;
    g.fillRect(half + b.x1 * scale, half + b.z1 * scale, w, hh);
  }
  // arena edge
  g.strokeStyle = 'rgba(126,224,255,.45)'; g.lineWidth = 3;
  g.beginPath(); g.arc(half, half, ARENA * scale, 0, TAU); g.stroke();
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    g.fillStyle = p.type === 'ammo' ? '#ffd166' : '#6ee7a0';
    g.beginPath(); g.arc(half + p.mesh.position.x * scale, half + p.mesh.position.z * scale, 6, 0, TAU); g.fill();
  }
  for (let i = 0; i < zombies.length; i++) {
    const z = zombies[i];
    if (!z.alive) continue;
    g.fillStyle = z.type === 'boss' ? '#ff4de0' : z.type === 'brute' ? '#ff8a4d' : '#ff4d4d';
    const r = z.type === 'boss' ? 9 : z.type === 'brute' ? 7 : 5;
    g.beginPath(); g.arc(half + z.group.position.x * scale, half + z.group.position.z * scale, r, 0, TAU); g.fill();
  }
  const px = half + player.pos.x * scale, pz = half + player.pos.z * scale;
  g.save(); g.translate(px, pz); g.rotate(-player.yaw + Math.PI);
  g.fillStyle = '#7ee0ff';
  g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 11); g.lineTo(0, 6); g.lineTo(-9, 11); g.closePath(); g.fill();
  g.restore();
  g.restore();
}
function toggleBigMap(force) {
  const el = $('bigMap');
  if (!el) return;
  const open = (force === undefined) ? !el.classList.contains('show') : !!force;
  el.classList.toggle('show', open);
  if (open) { drawBigMap(); bigMapT = 9; }
  else bigMapT = 0;
}
function updateBigMap(dt) {
  if (bigMapT <= 0) return;
  bigMapT -= dt;
  if (bigMapT <= 0) { toggleBigMap(false); return; }
  bigMapTick += dt;
  if (bigMapTick > 0.12) { bigMapTick = 0; drawBigMap(); }
}

/* ---------------- v26: movable, resizable touch buttons ---------------- */
const BTN_BASE = {
  btnFire: { w: 104, f: 22 }, btnReload: { w: 58, f: 22 }, btnNade: { w: 58, f: 20 },
  btnJump: { w: 58, f: 17 }, btnSlide: { w: 58, f: 16 }, btnSwap: { w: 58, f: 20 },
  btnPause: { w: 46, f: 14 }, btnCam: { w: 46, f: 13 }, btnDoor: { w: 46, f: 13 }, btnMap: { w: 46, f: 13 }
};
const BTN_NAMES = {
  btnFire: 'ضرب', btnReload: 'تلقيم', btnNade: 'قنبلة', btnJump: 'قفز', btnSlide: 'زحلق',
  btnSwap: 'تبديل السلاح', btnPause: 'وقفة', btnCam: 'كاميرا', btnDoor: 'باب', btnMap: 'خريطة'
};
let BTN_LAYOUT = {}, BTN_EDIT = false, btnSel = null, btnDrag = null;

function loadBtnLayout() {
  try {
    const o = JSON.parse(localStorage.getItem('zombie3d_btns') || '{}');
    BTN_LAYOUT = (o && typeof o === 'object') ? o : {};
  } catch (e) { BTN_LAYOUT = {}; }
}
function saveBtnLayout() { try { localStorage.setItem('zombie3d_btns', JSON.stringify(BTN_LAYOUT)); } catch (e) { } }
function btnEntry(id) {
  if (!BTN_LAYOUT[id]) {
    const el = $(id);
    let x = 0.8, y = 0.5;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) { x = (r.left + r.width / 2) / window.innerWidth; y = (r.top + r.height / 2) / window.innerHeight; }
    }
    BTN_LAYOUT[id] = { x: x, y: y, s: 1, h: 0 };
  }
  const c = BTN_LAYOUT[id];
  if (typeof c.x !== 'number') c.x = 0.8;
  if (typeof c.y !== 'number') c.y = 0.5;
  if (typeof c.s !== 'number') c.s = 1;
  c.h = c.h ? 1 : 0;
  return c;
}
function applyBtnLayout() {
  Object.keys(BTN_BASE).forEach((id) => {
    const el = $(id);
    if (!el) return;
    const c = BTN_LAYOUT[id];
    if (!c) {
      el.classList.remove('custom', 'btnhidden');
      el.style.left = el.style.top = el.style.width = el.style.height = el.style.fontSize = '';
      return;
    }
    const b = BTN_BASE[id];
    el.classList.add('custom');
    el.classList.toggle('btnhidden', !!c.h);
    el.style.left = (c.x * 100).toFixed(2) + '%';
    el.style.top = (c.y * 100).toFixed(2) + '%';
    el.style.width = Math.round(b.w * c.s) + 'px';
    el.style.height = Math.round(b.w * c.s) + 'px';
    el.style.fontSize = (b.f * c.s).toFixed(1) + 'px';
  });
}
function showBtnPanel(id) {
  const p = $('btnEditPanel');
  if (!p) return;
  if (!id) { p.classList.add('hidden'); return; }
  const c = BTN_LAYOUT[id];
  $('btnEditName').textContent = (BTN_NAMES[id] || id) + (c && c.h ? ' — مخفي' : '');
  $('btnHide').textContent = (c && c.h) ? 'إظهار' : 'إخفاء';
  const bar = $('btnEditBar');
  if (bar) p.style.top = Math.round(bar.getBoundingClientRect().bottom + 8) + 'px';
  p.classList.remove('hidden');
}
function selectBtn(id) {
  btnSel = id;
  document.querySelectorAll('.tbtn.sel').forEach((b) => b.classList.remove('sel'));
  const el = $(id);
  if (el) el.classList.add('sel');
  showBtnPanel(id);
}
function openBtnEditor() {
  BTN_EDIT = true; btnDrag = null; btnSel = null;
  document.body.classList.add('btnedit');
  ['startScreen', 'pauseScreen', 'settingsScreen', 'overScreen', 'cardScreen', 'shopScreen', 'dailyScreen'].forEach((id) => {
    const e = $(id); if (e) e.classList.add('hidden');
  });
  $('hud').classList.remove('hidden');
  $('touchLayer').classList.remove('hidden');
  $('btnEditBar').classList.remove('hidden');
  showBtnPanel(null);
  if (game.state === 'playing') pauseGame();
  if (document.exitPointerLock) document.exitPointerLock();
  const rh = $('rotateHint'); if (rh) rh.classList.remove('show');
  applyBtnLayout();
  $('pauseScreen').classList.add('hidden');
}
function closeBtnEditor() {
  BTN_EDIT = false; btnDrag = null; btnSel = null;
  document.body.classList.remove('btnedit');
  document.querySelectorAll('.tbtn.sel').forEach((b) => b.classList.remove('sel'));
  $('btnEditBar').classList.add('hidden');
  showBtnPanel(null);
  saveBtnLayout();
  applyBtnLayout();
  if (game.state !== 'playing' && game.state !== 'paused') {
    $('hud').classList.add('hidden');
    $('touchLayer').classList.add('hidden');
  }
  $('settingsScreen').classList.remove('hidden');
}
function resetBtnLayout() {
  BTN_LAYOUT = {};
  saveBtnLayout();
  applyBtnLayout();
  showBtnPanel(null);
  document.querySelectorAll('.tbtn.sel').forEach((b) => b.classList.remove('sel'));
}
function btnScale(delta) {
  if (!btnSel) return;
  const c = btnEntry(btnSel);
  c.s = clamp(Math.round((c.s + delta) * 10) / 10, 0.7, 1.9);
  applyBtnLayout(); saveBtnLayout(); showBtnPanel(btnSel);
}
function btnToggleHidden() {
  if (!btnSel) return;
  const c = btnEntry(btnSel);
  c.h = c.h ? 0 : 1;
  applyBtnLayout(); saveBtnLayout(); showBtnPanel(btnSel);
}
function setupBtnEditor() {
  loadBtnLayout();
  applyBtnLayout();
  window.addEventListener('resize', () => { if (!BTN_EDIT) applyBtnLayout(); });

  // capture phase so the gameplay handlers on the buttons never see the touch
  document.addEventListener('pointerdown', (e) => {
    if (!BTN_EDIT) return;
    const t = e.target;
    const el = (t && t.closest) ? t.closest('.tbtn') : null;
    if (!el) {
      // tapping empty space drops the selection so every button is visible again
      btnSel = null;
      document.querySelectorAll('.tbtn.sel').forEach((b) => b.classList.remove('sel'));
      showBtnPanel(null);
      return;
    }
    e.preventDefault(); e.stopPropagation();
    const c = btnEntry(el.id);
    btnDrag = { id: el.id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, moved: false };
    selectBtn(el.id);
    const panel0 = $('btnEditPanel');
    if (panel0) panel0.classList.add('hidden');
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!BTN_EDIT || !btnDrag) return;
    const dx = e.clientX - btnDrag.sx, dy = e.clientY - btnDrag.sy;
    if (!btnDrag.moved && Math.hypot(dx, dy) < 6) return;
    btnDrag.moved = true;
    e.preventDefault(); e.stopPropagation();
    const c = btnEntry(btnDrag.id);
    c.x = clamp(btnDrag.ox + dx / window.innerWidth, 0.05, 0.95);
    c.y = clamp(btnDrag.oy + dy / window.innerHeight, 0.07, 0.93);
    applyBtnLayout();
  }, true);
  document.addEventListener('pointerup', (e) => {
    if (!BTN_EDIT || !btnDrag) return;
    if (btnDrag.moved) { saveBtnLayout(); e.preventDefault(); e.stopPropagation(); }
    const selId = btnDrag.id;
    btnDrag = null;
    showBtnPanel(selId);
  }, true);
  document.addEventListener('pointercancel', () => { btnDrag = null; }, true);
  // a finger drag must never scroll or pan the page while editing
  document.addEventListener('touchmove', (e) => {
    if (BTN_EDIT && btnDrag) { e.preventDefault(); e.stopPropagation(); }
  }, { capture: true, passive: false });
  // no gameplay clicks while editing
  document.addEventListener('click', (e) => {
    if (BTN_EDIT && e.target && e.target.closest && e.target.closest('.tbtn')) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  const ver = $('verTxt');
  if (ver) ver.textContent = window.__version || '';
  const hard = $('btnHardReload');
  if (hard) hard.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.map((k) => caches.delete(k))); }
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        const rs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(rs.map((r) => r.unregister()));
      }
    } catch (err) { }
    location.reload(true);
  });
  const open = $('btnEditOpen');
  if (open) open.addEventListener('click', (e) => { e.preventDefault(); openBtnEditor(); });
  const done = $('btnEditDone');
  if (done) done.addEventListener('click', (e) => { e.preventDefault(); closeBtnEditor(); });
  const rst = $('btnEditReset');
  if (rst) rst.addEventListener('click', (e) => { e.preventDefault(); resetBtnLayout(); });
  const big = $('btnBigger');
  if (big) big.addEventListener('click', (e) => { e.preventDefault(); btnScale(0.1); });
  const small = $('btnSmaller');
  if (small) small.addEventListener('click', (e) => { e.preventDefault(); btnScale(-0.1); });
  const hide = $('btnHide');
  if (hide) hide.addEventListener('click', (e) => { e.preventDefault(); btnToggleHidden(); });
  const one = $('btnResetOne');
  if (one) one.addEventListener('click', (e) => {
    e.preventDefault();
    if (!btnSel) return;
    delete BTN_LAYOUT[btnSel];
    applyBtnLayout(); saveBtnLayout(); showBtnPanel(btnSel);
  });
}

/* ---------------- settings screen wiring ---------------- */
function applyMapPick() {
  document.querySelectorAll('.segbtn[data-map]').forEach((b) => {
    b.classList.toggle('on', b.dataset.map === CFG.map);
  });
}

function applyCharacter() {
  document.querySelectorAll('.segbtn[data-ch]').forEach((b) => {
    b.classList.toggle('on', b.dataset.ch === CFG.character);
  });
}

function syncMusic() {
  if (CFG.music) Music.start(); else Music.stop();
}

function setupSettings() {
  const scr = $('settingsScreen');
  if (!scr) return;
  const open = () => { syncCfgUI(); renderAch(); scr.classList.remove('hidden'); const rh = $('rotateHint'); if (rh) { rh.classList.remove('show'); rotateTimer = 0; } };
  const close = () => scr.classList.add('hidden');
  ['btnSettingsStart', 'btnSettingsPause', 'btnSettingsOver'].forEach((id) => {
    const b = $(id); if (b) b.addEventListener('click', open);
  });
  const back = $('btnSettingsBack'); if (back) back.addEventListener('click', close);
  document.querySelectorAll('.volRange').forEach((r) => {
    r.addEventListener('input', () => {
      CFG.vol = clamp(parseInt(r.value, 10) / 100, 0, 1);
      Sfx.setVolume(CFG.vol); syncCfgUI(); saveCfg();
    });
  });
  document.querySelectorAll('.segbtn[data-q]').forEach((b) => b.addEventListener('click', () => { setQuality(b.dataset.q); syncCfgUI(); }));
  document.querySelectorAll('.segbtn[data-dn]').forEach((b) => b.addEventListener('click', () => {
    CFG.dmgNums = (b.dataset.dn === 'on');
    if (!CFG.dmgNums) clearDamageNumbers();
    saveCfg(); syncCfgUI();
  }));
  document.querySelectorAll('.segbtn[data-bs]').forEach((b) => b.addEventListener('click', () => {
    CFG.btnSize = (b.dataset.bs === 'big') ? 'big' : 'normal';
    applyCfg(); saveCfg();
  }));
  document.querySelectorAll('.segbtn[data-mus]').forEach((b) => b.addEventListener('click', () => {
    CFG.music = (b.dataset.mus === 'on');
    document.querySelectorAll('.segbtn[data-mus]').forEach((x) => x.classList.toggle('on', x.dataset.mus === b.dataset.mus));
    saveCfg(); syncMusic();
  }));
  document.querySelectorAll('.segbtn[data-ann]').forEach((b) => b.addEventListener('click', () => {
    CFG.announcer = (b.dataset.ann === 'on');
    document.querySelectorAll('.segbtn[data-ann]').forEach((x) => x.classList.toggle('on', x.dataset.ann === b.dataset.ann));
    saveCfg();
  }));
  document.querySelectorAll('.segbtn[data-map]').forEach((b) => b.addEventListener('click', () => {
    if (CFG.map === b.dataset.map) return;
    CFG.map = b.dataset.map; saveCfg();
    rebuildWorld();
    applyMapPick();
    showToast('الخريطة: ' + (MAPS[CFG.map] || 'الشارع'));
  }));
  document.querySelectorAll('.segbtn[data-ch]').forEach((b) => b.addEventListener('click', () => {
    CFG.character = b.dataset.ch; saveCfg(); applyCharacter();
    showToast('الشخصية: ' + CHARS[CFG.character].name + ' — ' + CHARS[CFG.character].desc);
  }));
  document.querySelectorAll('.segbtn[data-hd]').forEach((b) => b.addEventListener('click', () => {
    CFG.hand = (b.dataset.hd === 'left') ? 'left' : 'right';
    applyCfg(); saveCfg();
  }));
  const mapBtn = $('btnMap');
  if (mapBtn) mapBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); toggleBigMap(); });
  const bm = $('bigMap');
  if (bm) bm.addEventListener('pointerdown', () => toggleBigMap(false));
}

/* ============================================================
   GRENADES
   ============================================================ */
const grenades = [];
let grenadeGeo = null, grenadeMat = null;
function throwGrenade() {
  if (game.state !== 'playing' || !player.alive) return;
  if (player.grenades <= 0) { Sfx.empty(); showToast('مفيش قنابل'); return; }
  player.grenades--;
  bumpDaily('nade', 1);
  if (!grenadeGeo) grenadeGeo = new THREE.SphereGeometry(0.14, 8, 6);
  if (!grenadeMat) grenadeMat = mat(0x39482c);
  const mesh = new THREE.Mesh(grenadeGeo, grenadeMat);
  const cp = camera.position.clone();
  camera.getWorldDirection(_aimDir);
  mesh.position.copy(cp).addScaledVector(_aimDir, 0.6);
  scene.add(mesh);
  grenades.push({
    mesh: mesh,
    vel: new THREE.Vector3(_aimDir.x * 13, _aimDir.y * 13 + 4.2, _aimDir.z * 13),
    fuse: 1.7
  });
  Sfx.throwNade();
  game.hudDirty = true;
}

function explodeAt(pos, radius, dmg) {
  Sfx.boom();
  game.shake = Math.min(0.9, game.shake + 0.55);
  particles.burst(pos, 34, { color: { r: 1, g: 0.62, b: 0.2 }, speed: 7, size: 0.22, life: 0.75, up: 1.4, gravity: 9 });
  particles.burst(pos, 16, { color: { r: 0.35, g: 0.33, b: 0.3 }, speed: 4, size: 0.3, life: 1.1, up: 1.0, gravity: 2 });
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (!z.alive) continue;
    const gp = z.group.position;
    const d = Math.hypot(gp.x - pos.x, gp.z - pos.z);
    if (d > radius) continue;
    const fall = 1 - 0.55 * (d / radius);
    damageZombie(z, dmg * fall, false, { x: gp.x, y: gp.y + 1.1, z: gp.z });
    z.burn = Math.max(z.burn || 0, 1.2);
  }
  // the blast hurts the player as well, softer than the zombies
  if (player.alive && game.state === 'playing') {
    const dp = Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z);
    if (dp < radius) takeDamage(dmg * (1 - 0.5 * (dp / radius)) * 0.6, pos);
  }
  // chain-detonate nearby barrels
  barrels.forEach((b) => {
    if (!b.alive) return;
    const d = Math.hypot(b.x - pos.x, b.z - pos.z);
    if (d < radius * 0.8) { b.alive = false; b.mesh.visible = false; explodeAt(new THREE.Vector3(b.x, 0.8, b.z), 4.2, 120); }
  });
}

function updateGrenades(dt) {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i];
    g.fuse -= dt;
    g.vel.y -= 16 * dt;
    g.mesh.position.x += g.vel.x * dt;
    g.mesh.position.y += g.vel.y * dt;
    g.mesh.position.z += g.vel.z * dt;
    g.mesh.rotation.x += dt * 8;
    if (g.mesh.position.y < 0.14) {
      g.mesh.position.y = 0.14;
      g.vel.y = Math.abs(g.vel.y) * 0.35;
      g.vel.x *= 0.62; g.vel.z *= 0.62;
    }
    let near = false;
    for (let k = 0; k < zombies.length; k++) {
      const z = zombies[k];
      if (!z.alive) continue;
      if (Math.hypot(z.group.position.x - g.mesh.position.x, z.group.position.z - g.mesh.position.z) < 1.1) { near = true; break; }
    }
    if (g.fuse <= 0 || near) {
      explodeAt(g.mesh.position.clone(), 4.6, 175);
      scene.remove(g.mesh);
      grenades.splice(i, 1);
    }
  }
}

/* ============================================================
   BETWEEN-WAVE UPGRADES
   ============================================================ */
let UP_COUNTS = {};
const UPGRADES = [
  {
    id: 'mag', name: 'مخزن أكبر', desc: '+25% في مخزن كل الأسلحة', cost: 60,
    apply: () => { WEAPONS.forEach((w) => { if (w.magSize > 0) { w.magSize = Math.round(w.magSize * 1.25); w.mag = w.magSize; w.maxReserve = Math.round(w.maxReserve * 1.2); } }); }
  },
  {
    id: 'dmg', name: 'ضرر أعلى', desc: '+15% ضرر لكل الأسلحة', cost: 80,
    apply: () => { WEAPONS.forEach((w) => { w.dmg = Math.round(w.dmg * 1.15 * 10) / 10; }); }
  },
  {
    id: 'recoil', name: 'ارتداد أقل', desc:'-30% ارتداد', cost: 50,
    apply: () => { WEAPONS.forEach((w) => { w.recoil *= 0.7; w.spread *= 0.85; }); }
  },
  {
    id: 'reload', name: 'تلقيم أسرع', desc: '-20% وقت التلقيم', cost: 50,
    apply: () => { WEAPONS.forEach((w) => { if (w.reloadTime > 0) w.reloadTime = Math.max(0.35, w.reloadTime * 0.8); }); }
  },
  {
    id: 'armor', name: 'سترة واقية', desc: '+40 درع فورًا', cost: 40,
    apply: () => { player.armor = Math.min(player.maxArmor, player.armor + 40); }
  },
  {
    id: 'nade', name: 'قنبلة زيادة', desc: '+1 قنبلة', cost: 35,
    apply: () => { player.grenades = Math.min(player.maxGrenades, player.grenades + 1); }
  },
  {
    id: 'hp', name: 'صحة أعلى', desc: '+25 صحة قصوى وتعبئة', cost: 70,
    apply: () => { player.maxHp += 25; player.hp = Math.min(player.maxHp, player.hp + 25); }
  }
];
let upChoices = [];
function upCost(u) { return Math.round(u.cost * (1 + 0.5 * (UP_COUNTS[u.id] || 0))); }
function showUpgrades() {
  const el = $('upgradePanel');
  if (!el) return;
  const pool = UPGRADES.slice();
  upChoices = [];
  for (let k = 0; k < 3 && pool.length; k++) {
    const i = Math.floor(Math.random() * pool.length);
    upChoices.push(pool.splice(i, 1)[0]);
  }
  const box = $('upList');
  box.innerHTML = '';
  upChoices.forEach((u, i) => {
    const b = document.createElement('button');
    b.className = 'upbtn';
    b.dataset.up = u.id;
    const nm = document.createElement('b'); nm.textContent = u.name;
    const ds = document.createElement('span'); ds.className = 'updesc'; ds.textContent = u.desc;
    const cs = document.createElement('span'); cs.className = 'upcost'; cs.textContent = upCost(u) + ' نقطة';
    b.appendChild(nm); b.appendChild(ds); b.appendChild(cs);
    b.addEventListener('click', () => buyUpgrade(u));
    box.appendChild(b);
  });
  $('upCredits').textContent = String(game.credits);
  el.classList.remove('hidden');
}
function hideUpgrades() {
  const el = $('upgradePanel');
  if (el) el.classList.add('hidden');
}
function buyUpgrade(u) {
  const cost = upCost(u);
  if (game.credits < cost) { showToast('محتاج ' + (cost - game.credits) + ' نقطة كمان'); Sfx.empty(); return; }
  game.credits -= cost;
  UP_COUNTS[u.id] = (UP_COUNTS[u.id] || 0) + 1;
  u.apply();
  Sfx.pickup();
  game.hudDirty = true;
  showToast('اشتريت: ' + u.name);
  showUpgrades();
}

/* ============================================================
   GAME FLOW
   ============================================================ */
function tryFire() {
  const w = curWeapon();
  if (game.reloading > 0) return;
  const free = (w.kind === 'melee' || w.kind === 'flame' || w.kind === 'taser');
  if (input.firePressed) {
    input.firePressed = false;
    if (w.mag > 0 || free) shoot(); else { Sfx.empty(); startReload(); }
    return;
  }
  if (input.firing && (w.auto || input.fireHold || w.kind === 'melee') && game.time - game.lastShot >= w.rate) {
    if (w.mag > 0 || free) shoot(); else startReload();
  }
}

function updateBossBar() {
  let boss = null;
  for (let i = 0; i < zombies.length; i++) { if (zombies[i].alive && zombies[i].type === 'boss') { boss = zombies[i]; break; } }
  const wrap = $('bossWrap');
  if (!wrap) return;
  if (!boss) { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  $('bossFill').style.width = (clamp(boss.hp / boss.maxHp, 0, 1) * 100).toFixed(1) + '%';
  $('bossName').textContent = 'الزعيم' + (boss.stage === 2 ? ' — غضب كامل' : boss.stage === 1 ? ' — غاضب' : '');
}

function clearWorldEntities() {
  for (let i = zombies.length - 1; i >= 0; i--) scene.remove(zombies[i].group);
  zombies.length = 0;
  for (let i = pickups.length - 1; i >= 0; i--) scene.remove(pickups[i].mesh);
  pickups.length = 0;
  barrels.forEach((b) => { if (!b.alive) { b.alive = true; b.mesh.visible = true; b.mesh.scale.set(1.05, 1.25, 1.05); } });
}

function resetGame() {
  clearWorldEntities();
  const CH = CHARS[CFG.character] || CHARS.soldier;
  const pm = PROG.perms;
  player.maxHp = CH.hp + 8 * pm.hp;
  player.hp = player.maxHp;
  player.speedWalk = CH.walk * (1 + 0.02 * pm.speed);
  player.speedRun = CH.run * (1 + 0.02 * pm.speed);
  player.dmgMul = CH.dmg * (1 + 0.04 * pm.dmg);
  player.reloadMul = CH.reload * (1 - 0.04 * pm.reload);
  player.maxGrenades = 6 + Math.floor(pm.nade / 2);
  player.grenades = player.maxGrenades;
  player.jumpMul = 1 + 0.08 * (pm.jump || 0);
  player.slideMul = 1 + 0.10 * (pm.slide || 0);
  player.slideT = 0; player.slideCd = 0; player.slideDrop = 0;
  player.mantleT = 0; player.mantleCd = 0; player.mantleFrom = null; player.mantleTo = null;
  player.y = 0; player.vy = 0; player.grounded = true; player.dashT = 0; player.dashCd = 0;
  player.stamina = player.maxStamina;
  player.armor = 0;
  applyCard();
  player.grenades = 3;
  player.alive = true;
  for (let gi = grenades.length - 1; gi >= 0; gi--) { scene.remove(grenades[gi].mesh); grenades.splice(gi, 1); }
  player.invuln = 0;
  player.pos.set(0, 0, -2);
  player.group.position.set(0, 0, -2);
  player.yaw = 0;
  player.group.rotation.set(0, 0, 0);
  player.weapon = 0;
  player.unlocked = WEAPONS.map((w) => w.unlockWave <= 1);
  player.gunModels.forEach((m, i) => { m.visible = i === 0; });
  selectViewModel(0);
  WEAPONS.forEach((w, i) => { w.mag = AMMO_START[i].mag; w.reserve = AMMO_START[i].res; });
  game.lastPunch = 0; game.lastMelee = 0;
  if (viewmodel) viewmodel.kick = 0;
  game.score = 0; game.kills = 0; game.wave = 0; game.waveActive = false;
  game.shots = 0; game.hits = 0; game.weaponKills = []; game.streakBest = 0; game.killStreak = 0;
  game.credits = 0; UP_COUNTS = {}; hideUpgrades();
  game.startT = game.time;
  Music.setLevel(0); Music.setBoss(false);
  clearDamageNumbers();
  clearAcids();
  for (let i = 0; i < healthBars.length; i++) removeBar(healthBars[i]);
  healthBars.length = 0; clearHitArcs();
  const bm = $('bigMap'); if (bm) bm.classList.remove('show');
  const ss = $('settingsScreen'); if (ss) ss.classList.add('hidden');
  game.spawnQueue = []; game.spawnTimer = 0; game.waveGap = 0;
  game.reloading = 0; game.lastShot = 0; game.shake = 0; game.hitmark = 0;
  camYaw = 0; camPitch = -0.05;
  input.move.x = 0; input.move.y = 0; input.firing = false; input.firePressed = false; input.fireHold = false;
  game.hudDirty = true;
  updateHUD();
}

function startGame() {
  syncMusic();
  resetGame();
  Sfx.unlock();
  Sfx.setVolume(CFG.vol);
  game.state = 'playing';
  $('startScreen').classList.add('hidden');
  $('overScreen').classList.add('hidden');
  $('pauseScreen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (IS_TOUCH) $('touchLayer').classList.remove('hidden');
  startWave(1);
  requestLock();
  maybeShowRotate();
}

function pauseGame() {
  if (game.state !== 'playing') return;
  game.state = 'paused';
  input.firing = false; input.fireHold = false; input.move.x = 0; input.move.y = 0;
  $('pauseScreen').classList.remove('hidden');
  if (document.exitPointerLock) document.exitPointerLock();
}
function resumeGame() {
  if (game.state !== 'paused') return;
  game.state = 'playing';
  $('pauseScreen').classList.add('hidden');
  requestLock();
}

function gameOver() {
  const earned = Math.floor(game.score / 60);
  if (earned > 0) { PROG.coins += earned; saveProg(); }
  if (game.state === 'over') return;
  game.state = 'over';
  player.alive = false;
  input.firing = false; input.move.x = 0; input.move.y = 0;
  Sfx.over();
  if (document.exitPointerLock) document.exitPointerLock();
  $('touchLayer').classList.add('hidden');
  let best = 0;
  try { best = parseInt(localStorage.getItem('zombie3d_best') || '0', 10) || 0; } catch (e) { best = 0; }
  const isBest = game.score > best;
  if (isBest) { try { localStorage.setItem('zombie3d_best', String(game.score)); } catch (e) { } }
  const acc = game.shots > 0 ? Math.round((game.hits / game.shots) * 100) : 0;
  const dur = Math.max(0, Math.round(game.time - (game.startT || 0)));
  const mm = Math.floor(dur / 60), sss = dur % 60;
  $('ovWave').textContent = String(game.wave);
  $('ovKills').textContent = String(game.kills);
  $('ovScore').textContent = String(game.score);
  $('ovAcc').textContent = acc + '%';
  $('ovStreak').textContent = String(game.streakBest);
  $('ovTime').textContent = mm + ':' + (sss < 10 ? '0' : '') + sss;
  const wl = $('ovWeapons');
  if (wl) {
    wl.innerHTML = '';
    WEAPONS.forEach((w, i) => {
      const k = game.weaponKills[i] || 0;
      if (k > (BEST_W[w.id] || 0)) { BEST_W[w.id] = k; saveBestW(); }
      const d = document.createElement('div');
      d.className = 'wrow';
      d.innerHTML = '<span>' + w.name + '</span><span><b>' + k + '</b> قتيل · أحسن جلسة ' + (BEST_W[w.id] || 0) + '</span>';
      wl.appendChild(d);
    });
  }
  if (game.score > 0) {
    TOP.push({ score: game.score, wave: game.wave, kills: game.kills });
    TOP.sort((a, b) => b.score - a.score);
    TOP = TOP.slice(0, TOPN);
    saveTop();
  }
  const tl = $('ovTop');
  if (tl) {
    tl.innerHTML = '';
    TOP.forEach((r, i) => {
      const d = document.createElement('div');
      d.className = 'wrow' + (i === 0 ? ' top' : '');
      d.innerHTML = '<span>' + (i + 1) + '. الموجة ' + r.wave + ' · ' + r.kills + ' قتيل</span><span><b>' + r.score + '</b></span>';
      tl.appendChild(d);
    });
  }
  STORE.games++;
  if (game.score > STORE.bestScore) STORE.bestScore = game.score;
  if (game.wave > STORE.bestWave) STORE.bestWave = game.wave;
  saveStore();
  checkAch();
  $('ovBest').textContent = isBest ? 'أعلى نتيجة جديدة!' : 'أعلى نتيجة: ' + best;
  setTimeout(() => { $('overScreen').classList.remove('hidden'); }, 900);
}

function shareResult() {
  const txt = 'لعبت نجاة من الزومبي 3D ووصلت للموجة ' + game.wave + ' وقتلت ' + game.kills +
    ' زومبي وجبت ' + game.score + ' نقطة. جرب تكسر رقمي: https://yousirallam28-eng.github.io/zombie3d/';
  try {
    if (navigator.share) {
      navigator.share({ title: 'نجاة من الزومبي 3D', text: txt, url: 'https://yousirallam28-eng.github.io/zombie3d/' }).catch(() => { });
      return;
    }
  } catch (e) { }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => showToast('النتيجة اتنسخت — الصقها في أي مكان')).catch(() => { });
      return;
    }
  } catch (e) { }
  showToast(txt);
}

/* ---------------- rotate hint ---------------- */
let rotateTimer = 0, rotateTid = null;
function maybeShowRotate() {
  if (!IS_TOUCH) return;
  if (window.innerHeight > window.innerWidth) {
    const el = $('rotateHint');
    el.classList.add('show');
    clearTimeout(rotateTid);
    rotateTid = setTimeout(() => { el.classList.remove('show'); rotateTimer = 0; }, 3500);
    el.onclick = () => { el.classList.remove('show'); clearTimeout(rotateTid); rotateTimer = 0; };
  }
}

/* ============================================================
   LOOP
   ============================================================ */
let menuT = 0, mmTick = 0;
let fps = 0, fpsAcc = 0, fpsFrames = 0;
let resTimer = 0, renderPR = 0, lightT = 0, worldLights = [];
function setRenderPR(v) { renderPR = Math.round(v * 100) / 100; if (renderer) renderer.setPixelRatio(renderPR); }

let saverAcc = 0;
function tick() {
  requestAnimationFrame(tick);
  const raw = clock.getDelta();
  // battery saver: cap the game at ~30 frames a second
  if (CFG.quality === 'low') {
    saverAcc += raw;
    if (saverAcc < 1 / 31) return;
    saverAcc = 0;
  }
  const dt = Math.min(0.05, raw);
  game.time += dt;
  fpsAcc += raw; fpsFrames++;
  if (fpsAcc > 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  // adaptive resolution: keep the frame rate up on weak phones by trading pixels
  if (game.state === 'playing') {
    resTimer += raw;
    if (resTimer > 1.5 && fps > 0) {
      resTimer = 0;
      const cap = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (fps < 27 && renderPR > 1.0) { setRenderPR(Math.max(1.0, renderPR - 0.25)); }
      else if (fps > 52 && renderPR < cap - 0.01) { setRenderPR(Math.min(cap, renderPR + 0.25)); }
    }
  }

  // keep only the nearest few point lights on: forward rendering pays for every light
  if (worldLights.length > 5) {
    lightT += dt;
    if (lightT > 0.4) {
      lightT = 0;
      const cp = camera.position;
      for (let i = 0; i < worldLights.length; i++) worldLights[i].userData.d2 = worldLights[i].position.distanceToSquared(cp);
      worldLights.sort((a, b) => a.userData.d2 - b.userData.d2);
      for (let i = 0; i < worldLights.length; i++) worldLights[i].visible = i < 5;
    }
  }
  if (game.state === 'playing') {
    readKeyboard();
    aimAssist(dt);
    updatePlayer(dt);
    updateStatus(dt);
    updateGrenades(dt);
    updateAcids(dt);
    updateZombies(dt);
    updateHealthBars();
  updateBossBar();
    updateWaves(dt);
    updatePickups(dt);
    updateBarrelsAndDoors(dt);
    updateEnvironment(dt);
    tryFire();
    if (game.reloading > 0) {
      game.reloading -= dt;
      if (game.reloading <= 0) finishReload();
    }
    updateCamera(dt);
    updateViewmodel(dt);
    updateSlideFx(dt);
    if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) hud.banner.classList.remove('show'); }
    game.hitmark = Math.max(0, game.hitmark - dt);
    updateCrosshair(dt);
    updateDamageNumbers(dt);
    updateHitArcs(dt);
    updateBigMap(dt);
  } else if (game.state === 'menu') {
    menuT += dt;
    camera.position.set(Math.sin(menuT * 0.09) * 24, 11 + Math.sin(menuT * 0.15) * 2.2, Math.cos(menuT * 0.09) * 24);
    camera.lookAt(0, 1.4, 0);
  } else if (game.state === 'over') {
    updateZombies(dt);
    updateCamera(dt);
  }

  if (rotateTimer > 0) { rotateTimer -= dt; if (rotateTimer <= 0) $('rotateHint').classList.remove('show'); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) hud.toast.classList.remove('show'); }

  particles.update(dt);
  tracers.update(dt);
  muzzle.update(dt);
  if (game.hudDirty && game.state !== 'menu') updateHUD();
  applyCamVisibility();
  if (game.state !== 'menu') { mmTick++; if (mmTick % 3 === 0) drawMinimap(); }
  renderer.render(scene, camera);
}

/* ============================================================
   INIT
   ============================================================ */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  setRenderPR(CFG.quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function setupScreens() {
  $('btnStart').addEventListener('click', showCards);
  $('btnResume').addEventListener('click', resumeGame);
  $('btnRestartPause').addEventListener('click', startGame);
  $('btnAgain').addEventListener('click', showCards);
  const sh = $('btnShare'); if (sh) sh.addEventListener('click', shareResult);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 250));
  document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'playing') pauseGame(); });
  document.querySelectorAll('.sensRange').forEach((r) => {
    r.addEventListener('input', () => { setSens(parseInt(r.value, 10) / 100); saveCfg(); });
  });
  setupSettings();
  setupShop();
  setupDaily();
  loadDaily();
  let savedSens = 1;
  try { savedSens = parseFloat(localStorage.getItem('zombie3d_sens') || '1') || 1; } catch (e) { savedSens = 1; }
  setSens(savedSens);
  $('keysDesktop').classList.toggle('hidden', IS_TOUCH);
  $('keysMobile').classList.toggle('hidden', !IS_TOUCH);
}

/* ---------------- PWA ---------------- */
function setupPWA() {
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    navigator.serviceWorker.register('sw.js').catch(function () { });
  }
  const installWrap = $('installWrap');
  const btn = $('btnInstall');
  const help = $('installHelp');
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  let deferred = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    if (installWrap) installWrap.classList.remove('hidden');
    if (btn) btn.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    if (installWrap) installWrap.classList.add('hidden');
  });

  if (btn) {
    if (!standalone) { btn.classList.remove('hidden'); }
    btn.addEventListener('click', async () => {
      if (deferred) {
        deferred.prompt();
        try { await deferred.userChoice; } catch (e) { }
        deferred = null;
        btn.classList.add('hidden');
        return;
      }
      if (help) help.classList.toggle('hidden');
    });
  }
  if (standalone && installWrap) installWrap.classList.add('hidden');
}

function init() {
  const canvas = $('scene');
  let ctxOk = false;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !IS_MOBILE, powerPreference: 'high-performance' });
    ctxOk = true;
  } catch (e) {
    ctxOk = false;
  }
  if (!ctxOk) {
    $('loading').classList.add('hidden');
    const err = $('err');
    err.style.display = 'flex';
    err.textContent = 'المتصفح مش قادر يشغّل الرسومات 3D. جرّب متصفح تاني (Chrome) أو حدّثه.';
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x0a1220, 1);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1220);
  scene.fog = new THREE.Fog(0x0a1220, 30, 108);
  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 11, 24);
  clock = new THREE.Clock();

  loadCfg();          // the map choice comes from storage, so load it before building the world
  buildTextures();
  buildGeometry();
  rebuildWorld();
  tracers = makeTracers();
  muzzle = makeMuzzle();
  scene.add(particles.points);

  ENV.hemi = new THREE.HemisphereLight(0x8fa9cc, 0x24282e, 2.1);
  scene.add(ENV.hemi);
  ENV.moon = new THREE.DirectionalLight(0xbcd2f0, 2.2);
  ENV.moon.position.set(-40, 60, -30);
  scene.add(ENV.moon);
  ENV.fill = new THREE.DirectionalLight(0x5a6f8c, 1.1);
  ENV.fill.position.set(30, 25, 40);
  scene.add(ENV.fill);
  ENV.rain = makeRain();

  buildPlayerMesh();
  scene.add(camera);
  buildViewmodel();
  loadCfg(); loadStore(); loadBestW(); loadTop(); loadAch(); loadProg();
  // battery saver turns itself on when the phone is low and not charging
  try {
    if (navigator.getBattery) {
      navigator.getBattery().then((bat) => {
        if (bat && !bat.charging && bat.level <= 0.2 && CFG.quality !== 'low') {
          CFG.quality = 'low';
          applyCfg(); saveCfg();
          showToast('وضع الموفّر اشتغل لوحده — البطارية قليلة');
        }
      }).catch(() => { });
    }
  } catch (e) { }
  cacheHud();
  setupInput();
  setupScreens();
  setupPWA();
  let savedCam = 'fp';
  try { savedCam = localStorage.getItem('zombie3d_cam') || 'fp'; } catch (e) { savedCam = 'fp'; }
  setCamMode(savedCam);
  onResize();
  applyCfg();
  setupBtnEditor();
  renderAch();
  applyCharacter();
  applyMapPick();

  window.__version = 'v29-smooth';
  window.__game = {
    game: game, player: player, zombies: zombies, WEAPONS: WEAPONS, input: input,
    start: startGame, spawn: createZombie, shoot: shoot,
    cam: () => ({ yaw: camYaw, pitch: camPitch, pos: camera.position.toArray() }),
    stats: () => ({ state: game.state, wave: game.wave, hp: player.hp, score: game.score, kills: game.kills, zombies: zombies.length, alive: aliveZombies(), pickups: pickups.length, reloading: game.reloading, mag: curWeapon().mag, fps: Math.round(fps), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
    setCam: (y, p) => { camYaw = y; camPitch = p; },
    camMode: () => camMode,
    project: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [+v.x.toFixed(3), +v.y.toFixed(3)]; },
    fwd: () => { const v = new THREE.Vector3(); camera.getWorldDirection(v); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; },
    setCamMode: setCamMode,
    over: gameOver, map: toggleBigMap, cfg: CFG,
    switch: switchWeapon, unlockAll: () => { player.unlocked = WEAPONS.map(() => true); },
    nade: throwGrenade, nades: () => grenades.length,
    jump: doJump, dash: doDash, slide: doSlide, pl: () => player,
    climb: () => findMantleTarget(),
    doMantle: () => { const t = findMantleTarget(); if (t) startMantle(t); return t; },
    ground: (x, z, y) => groundHeightAt(x, z, y),
    musicState: () => ({ level: Music.level(), tempo: Music.tempo(), boss: Music.boss() }),
    perf: () => ({ pr: renderPR, fps: Math.round(fps), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, lights: worldLights.filter((l) => l.visible).length, totalLights: worldLights.length }),
    saver: () => ({ quality: CFG.quality, fx: FX_MUL, rain: ENV.rain ? ENV.rain.visible : null, body: document.body.classList.contains('saver'), frame: renderer.info.render.frame }),
    setQuality: (q) => { CFG.quality = q === 'low' ? 'low' : 'high'; applyCfg(); saveCfg(); return CFG.quality; },
    setMap: (id) => { CFG.map = id; saveCfg(); rebuildWorld(); return MAP_ID; },
    btnLayout: () => BTN_LAYOUT,
    btnEdit: () => ({ on: BTN_EDIT, sel: btnSel }),
    openBtnEditor: openBtnEditor, closeBtnEditor: closeBtnEditor, resetBtnLayout: resetBtnLayout,
    btnRect: (id) => { const e = $(id); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), shown: getComputedStyle(e).display !== 'none' }; },
    cols: () => colliders.map((b) => ({ x1: +b.x1.toFixed(2), z1: +b.z1.toFixed(2), x2: +b.x2.toFixed(2), z2: +b.z2.toFixed(2), h: +b.h.toFixed(2), off: !!b.off, np: !!b.noPush, top: !!b.top, ramp: b.ramp === undefined ? null : +b.ramp.toFixed(2) })),
    blocked: (x, z, top) => blockedAbove(x, z, top),
    tops: () => colliders.filter((b) => b.top && !b.off).map((b) => ({ x1: +b.x1.toFixed(2), z1: +b.z1.toFixed(2), x2: +b.x2.toFixed(2), z2: +b.z2.toFixed(2), h: +b.h.toFixed(2) })),
    setMusic: (n, b) => { Music.setLevel(n); Music.setBoss(!!b); return { level: Music.level(), tempo: Music.tempo(), boss: Music.boss() }; },
    zt: (t, x, z) => createZombie(t, x, z, 1, 1), zlist: () => zombies, acids: () => acids.length, bars: () => healthBars.length,
    dmgZ: damageZombie, los: (a, b) => hasLineOfSight(a, b), queue: (n) => buildWaveQueue(n),
    step: (dt, n) => { for (let i = 0; i < (n || 1); i++) { updateZombies(dt); updateAcids(dt); updateHealthBars(); updateBossBar(); } },
    prog: () => PROG, addXP: addXP, shop: renderShop, music: () => Music.isPlaying(), announce: announce, share: shareResult, cards: () => cardOffers, showCards: showCards, daily: () => DAILY, bumpDaily: bumpDaily, stepP: (dt, n) => { for (let i = 0; i < (n || 1); i++) updatePlayer(dt); return [+player.pos.x.toFixed(2), +player.pos.z.toFixed(2), +player.y.toFixed(2)]; },
    env: ENV, doors: () => doors, door: toggleNearestDoor, collide: () => { resolveCollisions(player.pos, player.radius); return [+player.pos.x.toFixed(2), +player.pos.z.toFixed(2)]; }, barrels: () => barrels, setEnv: setEnvironment, stepE: (dt, n) => { for (let i = 0; i < (n || 1); i++) { updateBarrelsAndDoors(dt); updateEnvironment(dt); } },
    up: () => { showUpgrades(); return upChoices.map((u) => u.id); }, buy: (id) => { const u = UPGRADES.filter((q) => q.id === id)[0]; if (u) buyUpgrade(u); },
    fov: () => Math.round(camera.fov), wpn: () => curWeapon().id, punch: punch,
    dmgCount: () => dmgNums.length, arcs: () => hitArcs.length, ach: () => ACH_ON,
    hurt: (n) => takeDamage(n || 10, { x: player.pos.x + 3, z: player.pos.z }),
    viewmodel: () => (viewmodel ? { visible: viewmodel.group.visible, pos: viewmodel.group.position.toArray() } : null),
    probe: () => {
      const o = camera.position.clone();
      const d = new THREE.Vector3(); camera.getWorldDirection(d);
      const tw = wallDistance(o, d);
      const zs = zombies.filter((z) => z.alive).map((z) => {
        const gp = z.group.position, s = z.scale;
        return {
          type: z.type, hp: Math.round(z.hp),
          dist: +Math.hypot(gp.x - o.x, gp.z - o.z).toFixed(2),
          head: +raySphere(o.x, o.y, o.z, d.x, d.y, d.z, gp.x, gp.y + 1.86 * s, gp.z, 0.25 * s).toFixed(2),
          body: +raySphere(o.x, o.y, o.z, d.x, d.y, d.z, gp.x, gp.y + 1.12 * s, gp.z, 0.55 * s).toFixed(2)
        };
      });
      return { cam: [o.x.toFixed(2), o.y.toFixed(2), o.z.toFixed(2)], dir: [d.x.toFixed(3), d.y.toFixed(3), d.z.toFixed(3)], tWall: +tw.toFixed(2), zombies: zs, player: [player.pos.x.toFixed(2), player.pos.z.toFixed(2)] };
    }
  };

  $('loading').classList.add('hidden');
  renderer.render(scene, camera);
  tick();
}

if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(init, 30);
else window.addEventListener('DOMContentLoaded', () => setTimeout(init, 30));

})();
