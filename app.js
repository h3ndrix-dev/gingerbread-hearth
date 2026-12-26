import { HearthAudio } from './audio.js';

// Exact cutout coordinates extracted from assets/bakery-scene.webp (1344x756)
const LAYOUT = {
  width: 1344,
  height: 756,
  firebox: { x: 0.23289, y: 0.42725, w: 0.18229, h: 0.2791 },
  windowBounds: { x: 0.75223, y: 0.1918, w: 0.14509, h: 0.39418 },
  windowPanes: [
    { x: 0.75223, y: 0.21825, w: 0.05878, h: 0.12037 },
    { x: 0.75223, y: 0.34127, w: 0.05878, h: 0.11376 },
    { x: 0.75223, y: 0.46561, w: 0.05878, h: 0.11111 },
    { x: 0.8311, y: 0.1918, w: 0.06622, h: 0.13228 },
    { x: 0.83036, y: 0.32672, w: 0.06696, h: 0.12566 },
    { x: 0.83036, y: 0.46296, w: 0.06696, h: 0.12302 },
  ],
};

// Warm fairy-light bulb locations along the oven mantel and window sill (normalized)
const FAIRY_LIGHTS = [
  { x: 0.148, y: 0.312 }, { x: 0.196, y: 0.295 }, { x: 0.244, y: 0.304 },
  { x: 0.298, y: 0.312 }, { x: 0.352, y: 0.302 }, { x: 0.415, y: 0.313 },
  { x: 0.472, y: 0.319 }, { x: 0.506, y: 0.348 },
  { x: 0.692, y: 0.196 }, { x: 0.742, y: 0.132 }, { x: 0.818, y: 0.088 },
  { x: 0.888, y: 0.086 }, { x: 0.916, y: 0.158 }, { x: 0.911, y: 0.242 },
  { x: 0.715, y: 0.578 }, { x: 0.768, y: 0.592 }, { x: 0.822, y: 0.606 },
  { x: 0.875, y: 0.618 },
].map((p, i) => ({ ...p, phase: i * 1.17 + Math.random() * 2.2 }));

const canvas = document.getElementById('hearth-canvas');
const ctx = canvas.getContext('2d', { alpha: false });

const audio = new HearthAudio();

// UI elements
const titleEl = document.getElementById('hearth-title');
const dockEl = document.getElementById('control-dock');
const hintEl = document.getElementById('stir-hint');
const btnAudio = document.getElementById('btn-audio');
const iconAudioOff = document.getElementById('icon-audio-off');
const iconAudioOn = document.getElementById('icon-audio-on');
const ovenSlider = document.getElementById('oven-slider');
const ovenReadout = document.getElementById('oven-readout');
const btnStir = document.getElementById('btn-stir');
const btnFullscreen = document.getElementById('btn-fullscreen');
const iconFsEnter = document.getElementById('icon-fs-enter');
const iconFsExit = document.getElementById('icon-fs-exit');

// Scene state
let intensity = 0.58; // 0..1 controlled by oven slider
let smoothIntensity = 0.58;
let stirEnergy = 0; // temporary spike from clicking/dragging
let logJolt = 0; // tiny settle movement when embers are poked
let uiHideTimer = null;
let hintHideTimer = null;
let pointerDown = false;
let lastStirX = 0;
let lastStirY = 0;
let lastAudioStir = 0;
let dockHovered = false;
let sliderActive = false;

// Viewport cover transform
const view = { w: 1, h: 1, dpr: 1, scale: 1, ox: 0, oy: 0 };

// Load WebP art assets
const assets = {
  scene: null,
  winter: null,
  fireboxBack: null,
  logStack: null,
  logFront: null,
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Particle collections
const snowFlakes = [];
const embers = [];
const outEmbers = [];
const steamCurls = [];
const dustMotes = [];
const stirRipples = [];

// Pre-allocated painterly flame tongue descriptors
const BACK_FLAMES = Array.from({ length: 11 }, (_, i) => {
  const frac = i / 10;
  const center = 1 - Math.abs(frac - 0.5) * 1.9;
  return {
    u: 0.22 + frac * 0.56 + (Math.random() - 0.5) * 0.03,
    width: 0.14 + center * 0.06 + Math.random() * 0.03,
    height: 0.34 + center * 0.32 + Math.random() * 0.09,
    speed: 1.55 + Math.random() * 1.15,
    phase: Math.random() * Math.PI * 2,
    sway: 0.035 + Math.random() * 0.035,
    curl: (Math.random() - 0.5) * 0.045,
  };
});

const MID_FLAMES = Array.from({ length: 8 }, (_, i) => {
  const frac = i / 7;
  const center = 1 - Math.abs(frac - 0.5) * 1.9;
  return {
    u: 0.25 + frac * 0.5 + (Math.random() - 0.5) * 0.03,
    width: 0.11 + center * 0.045 + Math.random() * 0.025,
    height: 0.26 + center * 0.26 + Math.random() * 0.07,
    speed: 2.0 + Math.random() * 1.3,
    phase: Math.random() * Math.PI * 2,
    sway: 0.032 + Math.random() * 0.034,
    curl: (Math.random() - 0.5) * 0.04,
  };
});

const FRONT_FLAMES = Array.from({ length: 5 }, (_, i) => {
  const frac = i / 4;
  return {
    u: 0.31 + frac * 0.38 + (Math.random() - 0.5) * 0.03,
    width: 0.075 + Math.random() * 0.03,
    height: 0.1 + Math.random() * 0.065,
    speed: 2.5 + Math.random() * 1.5,
    phase: Math.random() * Math.PI * 2,
    sway: 0.026 + Math.random() * 0.024,
    curl: (Math.random() - 0.5) * 0.03,
  };
});

// Offscreen flame layer keeps flames lush, velvety, and painterly without blowing out logs
const flameCanvas = document.createElement('canvas');
const fctx = flameCanvas.getContext('2d');
let flameW = 0;
let flameH = 0;

function initParticles() {
  // 3-depth powdered-sugar snowfall inside the front window
  for (let i = 0; i < 145; i++) {
    const layer = i < 65 ? 0 : i < 118 ? 1 : 2;
    snowFlakes.push({
      x: Math.random(),
      y: Math.random(),
      layer,
      r: layer === 0 ? 0.7 + Math.random() * 0.9 : layer === 1 ? 1.2 + Math.random() * 1.3 : 2.1 + Math.random() * 2.1,
      vy: layer === 0 ? 0.055 + Math.random() * 0.035 : layer === 1 ? 0.1 + Math.random() * 0.055 : 0.15 + Math.random() * 0.08,
      vx: -0.015 + Math.random() * 0.03,
      swayAmp: 0.012 + layer * 0.008 + Math.random() * 0.012,
      swayFreq: 0.6 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      alpha: layer === 0 ? 0.38 + Math.random() * 0.28 : layer === 1 ? 0.62 + Math.random() * 0.28 : 0.78 + Math.random() * 0.2,
    });
  }

  // Ambient bakery flour / sugar motes floating in warm firelight
  for (let i = 0; i < 28; i++) {
    dustMotes.push({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 1.7,
      vx: -0.004 + Math.random() * 0.009,
      vy: -0.008 + Math.random() * 0.004,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.28,
    });
  }

  // Seed initial cozy embers & rising steam curls
  for (let i = 0; i < 26; i++) spawnEmber(Math.random());
  for (let i = 0; i < 16; i++) spawnSteam(Math.random());
}

function spawnEmber(lifeOffset = 0, burst = null) {
  const isBurst = Boolean(burst);
  const u = isBurst ? burst.u + (Math.random() - 0.5) * 0.16 : 0.12 + Math.random() * 0.76;
  const v = isBurst ? burst.v + (Math.random() - 0.5) * 0.08 : 0.8 + Math.random() * 0.16;
  const item = {
    u,
    v,
    vu: isBurst ? (Math.random() - 0.5) * (0.45 + burst.power * 0.55) : (Math.random() - 0.5) * 0.12,
    vv: isBurst ? -(0.35 + Math.random() * (0.75 + burst.power * 0.55)) : -(0.16 + Math.random() * 0.28),
    life: lifeOffset,
    maxLife: isBurst ? 0.9 + Math.random() * 1.45 : 1.3 + Math.random() * 1.9,
    size: isBurst ? 1.1 + Math.random() * 2.4 : 0.8 + Math.random() * 1.8,
    phase: Math.random() * Math.PI * 2,
    hot: isBurst ? 0.6 + Math.random() * 0.4 : Math.random(),
  };

  if (isBurst && Math.random() < 0.42) {
    const fb = LAYOUT.firebox;
    outEmbers.push({
      x: fb.x + u * fb.w,
      y: fb.y + v * fb.h,
      vx: (Math.random() - 0.5) * 0.055 + 0.008,
      vy: -(0.045 + Math.random() * 0.085),
      life: 0,
      maxLife: 1.0 + Math.random() * 1.25,
      size: 1.0 + Math.random() * 2.1,
      phase: Math.random() * Math.PI * 2,
    });
  } else {
    embers.push(item);
  }
}

function spawnSteam(lifeOffset = 0) {
  const fb = LAYOUT.firebox;
  // Graceful curling ribbons rising from the brick oven arch and gently above the cookie rack
  const fromOven = Math.random() < 0.82;
  steamCurls.push({
    x: fromOven
      ? fb.x + (0.24 + Math.random() * 0.52) * fb.w
      : 0.69 + Math.random() * 0.18,
    y: fromOven
      ? fb.y + 0.055 + Math.random() * 0.055
      : 0.75 + Math.random() * 0.04,
    vx: (Math.random() - 0.5) * 0.008 + (fromOven ? 0.004 : -0.003),
    vy: -(0.032 + Math.random() * 0.022) * (fromOven ? 1.0 : 0.72),
    length: fromOven ? 0.075 + Math.random() * 0.065 : 0.048 + Math.random() * 0.032,
    thickness: fromOven ? 0.0075 + Math.random() * 0.006 : 0.005 + Math.random() * 0.003,
    life: lifeOffset,
    maxLife: 2.5 + Math.random() * 2.1,
    phase: Math.random() * Math.PI * 2,
    curlAmp: 0.011 + Math.random() * 0.012,
    fromOven,
  });
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  view.w = w;
  view.h = h;
  view.dpr = dpr;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const imgRatio = LAYOUT.width / LAYOUT.height;
  const vpRatio = w / h;
  if (vpRatio > imgRatio) {
    view.scale = w / LAYOUT.width;
  } else {
    view.scale = h / LAYOUT.height;
  }

  const drawW = LAYOUT.width * view.scale;
  const drawH = LAYOUT.height * view.scale;
  // Slightly bias horizontal crop toward the brick hearth oven (42%) on narrow viewports
  const overflowX = drawW - w;
  view.ox = overflowX > 0 ? -overflowX * 0.34 : (w - drawW) * 0.5;
  view.oy = (h - drawH) * 0.5;
}

function sx(nx) {
  return view.ox + nx * LAYOUT.width * view.scale;
}
function sy(ny) {
  return view.oy + ny * LAYOUT.height * view.scale;
}
function sw(nw) {
  return nw * LAYOUT.width * view.scale;
}
function sh(nh) {
  return nh * LAYOUT.height * view.scale;
}

function clientToNorm(clientX, clientY) {
  return {
    x: (clientX - view.ox) / (LAYOUT.width * view.scale),
    y: (clientY - view.oy) / (LAYOUT.height * view.scale),
  };
}

function stirAt(normX, normY, power = 1.0, playSound = true) {
  const fb = LAYOUT.firebox;
  // Clamp ripple gently into the firebox bed so clicking anywhere still stirs the hearth cozily
  const u = Math.max(0.08, Math.min(0.92, (normX - fb.x) / fb.w));
  const v = Math.max(0.45, Math.min(0.94, (normY - fb.y) / fb.h));

  stirEnergy = Math.min(1.0, stirEnergy + 0.55 * power);
  logJolt = Math.min(1.0, logJolt + 0.7 * power);

  const count = Math.round(14 + power * 18);
  for (let i = 0; i < count; i++) {
    spawnEmber(0, { u, v, power });
  }

  stirRipples.push({
    x: fb.x + u * fb.w,
    y: fb.y + v * fb.h,
    age: 0,
    maxAge: 0.55,
    power,
  });

  if (playSound && performance.now() - lastAudioStir > 150) {
    lastAudioStir = performance.now();
    audio.triggerStir(power);
  }
}

// --- Rendering Helpers ---

function drawWindowExterior(t, dt) {
  const wb = LAYOUT.windowBounds;
  const x = sx(wb.x - 0.008);
  const y = sy(wb.y - 0.008);
  const w = sw(wb.w + 0.016);
  const h = sh(wb.h + 0.016);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Deep winter twilight sky fallback
  ctx.fillStyle = '#18243e';
  ctx.fillRect(x, y, w, h);

  if (assets.winter) {
    // Gentle atmospheric crop focusing on the streetlamp & snowy cottages
    const img = assets.winter;
    const cropX = img.width * 0.14;
    const cropY = img.height * 0.04;
    const cropW = img.width * 0.62;
    const cropH = img.height * 0.92;
    const panX = Math.sin(t * 0.08) * 3.5;
    ctx.drawImage(img, cropX, cropY, cropW, cropH, x - 6 + panX, y - 4, w + 12, h + 8);
  }

  // Slight twilight coolness so the warm interior hearth glows magically in contrast
  const skyGrad = ctx.createLinearGradient(x, y, x, y + h);
  skyGrad.addColorStop(0, 'rgba(18, 30, 62, 0.34)');
  skyGrad.addColorStop(0.55, 'rgba(26, 38, 66, 0.18)');
  skyGrad.addColorStop(1, 'rgba(32, 42, 68, 0.24)');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(x, y, w, h);

  // Subtle warm shimmer on the snowy streetlamp
  const lampX = x + w * 0.13;
  const lampY = y + h * 0.42;
  const lampPulse = 0.85 + Math.sin(t * 2.1) * 0.08 + Math.sin(t * 5.3) * 0.04;
  const lampGrad = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, w * 0.28);
  lampGrad.addColorStop(0, `rgba(255, 224, 150, ${0.22 * lampPulse})`);
  lampGrad.addColorStop(0.45, `rgba(255, 190, 95, ${0.08 * lampPulse})`);
  lampGrad.addColorStop(1, 'rgba(255, 190, 95, 0)');
  ctx.fillStyle = lampGrad;
  ctx.fillRect(x, y, w, h);

  // Drifting powdered-sugar snow (3 parallax layers)
  const gust = Math.sin(t * 0.32) * 0.025 + Math.sin(t * 0.71) * 0.014;
  for (const f of snowFlakes) {
    f.y += f.vy * dt;
    f.x += (f.vx + gust * (0.4 + f.layer * 0.35) + Math.sin(t * f.swayFreq + f.phase) * f.swayAmp) * dt;
    if (f.y > 1.04) {
      f.y = -0.04;
      f.x = Math.random();
    }
    if (f.x < -0.05) f.x = 1.05;
    if (f.x > 1.05) f.x = -0.05;

    const px = x + f.x * w;
    const py = y + f.y * h;
    const r = f.r * Math.max(0.75, view.scale * 1.15);

    if (f.layer === 2) {
      const sg = ctx.createRadialGradient(px, py, 0, px, py, r * 1.6);
      sg.addColorStop(0, `rgba(255, 252, 245, ${f.alpha})`);
      sg.addColorStop(0.55, `rgba(235, 242, 255, ${f.alpha * 0.52})`);
      sg.addColorStop(1, 'rgba(235, 242, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(px, py, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255, 252, 246, ${f.alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft corner frost & faint warm glass reflection inside every individual pane
  for (const pane of LAYOUT.windowPanes) {
    const px = sx(pane.x);
    const py = sy(pane.y);
    const pw = sw(pane.w);
    const ph = sh(pane.h);

    const frost = ctx.createRadialGradient(px + pw * 0.5, py + ph * 0.5, Math.min(pw, ph) * 0.25, px + pw * 0.5, py + ph * 0.5, Math.max(pw, ph) * 0.78);
    frost.addColorStop(0, 'rgba(220, 236, 255, 0)');
    frost.addColorStop(0.72, 'rgba(228, 240, 255, 0.08)');
    frost.addColorStop(1, 'rgba(240, 247, 255, 0.26)');
    ctx.fillStyle = frost;
    ctx.fillRect(px, py, pw, ph);

    // Subtle interior amber candle reflection sweeping softly across the glass
    const refl = 0.03 + (smoothIntensity + stirEnergy * 0.5) * 0.045;
    const rg = ctx.createLinearGradient(px, py + ph, px + pw, py);
    rg.addColorStop(0, `rgba(255, 178, 92, ${refl * 1.3})`);
    rg.addColorStop(0.45, `rgba(255, 200, 130, ${refl * 0.25})`);
    rg.addColorStop(1, 'rgba(255, 230, 190, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(px, py, pw, ph);
  }

  ctx.restore();
}

function drawOrganicFlame(targetCtx, baseX, baseY, width, height, sway, curl, t, phase, alpha, brightness) {
  // Painterly S-curved licking flame tongue with rounded belly and wispy curled tip
  const midY = baseY - height * 0.44;
  const tipX = baseX + sway;
  const tipY = baseY - height;
  const bellyShift = Math.sin(t * 2.6 + phase) * width * 0.16;

  // Outer crimson-amber body
  targetCtx.beginPath();
  targetCtx.moveTo(baseX - width * 0.44, baseY + height * 0.04);
  targetCtx.bezierCurveTo(
    baseX - width * 0.64 + bellyShift * 0.4,
    baseY - height * 0.22,
    baseX - width * 0.36 + sway * 0.45 + curl,
    midY - height * 0.12,
    tipX,
    tipY
  );
  targetCtx.bezierCurveTo(
    baseX + width * 0.34 + sway * 0.55 - curl * 0.6,
    midY - height * 0.08,
    baseX + width * 0.62 + bellyShift * 0.4,
    baseY - height * 0.2,
    baseX + width * 0.44,
    baseY + height * 0.04
  );
  targetCtx.quadraticCurveTo(baseX, baseY + height * 0.1, baseX - width * 0.44, baseY + height * 0.04);
  targetCtx.closePath();

  const outer = targetCtx.createLinearGradient(baseX, baseY + height * 0.08, tipX, tipY);
  outer.addColorStop(0, `rgba(186, 36, 6, ${alpha * 0.92})`);
  outer.addColorStop(0.28, `rgba(238, 86, 12, ${alpha * 0.95})`);
  outer.addColorStop(0.62, `rgba(255, 152, 26, ${alpha * 0.85})`);
  outer.addColorStop(0.88, `rgba(255, 200, 62, ${alpha * 0.42})`);
  outer.addColorStop(1, 'rgba(255, 130, 18, 0)');
  targetCtx.fillStyle = outer;
  targetCtx.fill();

  // Warm golden inner heart (rounded & nested smoothly inside outer flame)
  const iw = width * 0.56;
  const ih = height * 0.62;
  const iTipX = baseX + sway * 0.52;
  const iTipY = baseY - ih;
  targetCtx.beginPath();
  targetCtx.moveTo(baseX - iw * 0.46, baseY + height * 0.02);
  targetCtx.bezierCurveTo(
    baseX - iw * 0.62 + bellyShift * 0.25,
    baseY - ih * 0.28,
    baseX - iw * 0.34 + sway * 0.28,
    baseY - ih * 0.72,
    iTipX,
    iTipY
  );
  targetCtx.bezierCurveTo(
    baseX + iw * 0.34 + sway * 0.32,
    baseY - ih * 0.7,
    baseX + iw * 0.62 + bellyShift * 0.25,
    baseY - ih * 0.26,
    baseX + iw * 0.46,
    baseY + height * 0.02
  );
  targetCtx.closePath();

  const inner = targetCtx.createLinearGradient(baseX, baseY, iTipX, iTipY);
  inner.addColorStop(0, `rgba(255, 196, 68, ${alpha * 0.9 * brightness})`);
  inner.addColorStop(0.42, `rgba(255, 224, 108, ${alpha * 0.82 * brightness})`);
  inner.addColorStop(0.82, `rgba(255, 238, 168, ${alpha * 0.38 * brightness})`);
  inner.addColorStop(1, 'rgba(255, 196, 68, 0)');
  targetCtx.fillStyle = inner;
  targetCtx.fill();
}

function renderFlameGroup(flames, w, h, heightScale, t, energy, baseV, alphaBase, brightness, blurPx) {
  const tw = Math.max(64, Math.round(w));
  const th = Math.max(64, Math.round(h));
  if (flameW !== tw || flameH !== th) {
    flameCanvas.width = tw;
    flameCanvas.height = th;
    flameW = tw;
    flameH = th;
  }
  fctx.clearRect(0, 0, tw, th);
  fctx.save();
  fctx.filter = `blur(${blurPx}px)`;
  fctx.globalCompositeOperation = 'source-over';

  for (const fl of flames) {
    const wave =
      Math.sin(t * fl.speed + fl.phase) * 0.58 +
      Math.sin(t * fl.speed * 1.85 + fl.phase * 1.3) * 0.42;
    const sway = (wave * fl.sway + Math.sin(t * 1.25 + fl.phase * 0.4) * 0.018) * tw;
    const curl = Math.sin(t * fl.speed * 1.4 + fl.phase) * fl.curl * tw;
    const fh = fl.height * th * heightScale * (0.86 + Math.sin(t * fl.speed * 1.45 + fl.phase) * 0.14);
    drawOrganicFlame(
      fctx,
      fl.u * tw,
      th * baseV,
      fl.width * tw,
      fh,
      sway,
      curl,
      t,
      fl.phase,
      alphaBase,
      brightness
    );
  }
  fctx.restore();
}

function drawFireboxInterior(t, dt) {
  const fb = LAYOUT.firebox;
  const x = sx(fb.x - 0.008);
  const y = sy(fb.y - 0.008);
  const w = sw(fb.w + 0.016);
  const h = sh(fb.h + 0.016);

  const energy = Math.min(1.42, 0.2 + smoothIntensity * 0.8 + stirEnergy * 0.5);
  const flicker =
    0.88 +
    Math.sin(t * 6.9) * 0.05 +
    Math.sin(t * 13.1) * 0.036 +
    Math.sin(t * 21.3) * 0.02;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Deep warm soot background fallback
  ctx.fillStyle = '#140703';
  ctx.fillRect(x, y, w, h);

  // Curved herringbone brick oven dome backdrop
  if (assets.fireboxBack) {
    ctx.drawImage(assets.fireboxBack, x - w * 0.04, y - h * 0.03, w * 1.08, h * 1.08);
    // Rich dark soot shadow so the warm flickering firelight carves deep 3D curvature
    const domeDark = 0.72 - Math.min(0.46, energy * 0.34);
    ctx.fillStyle = `rgba(14, 5, 2, ${domeDark})`;
    ctx.fillRect(x, y, w, h);
  }

  // Dynamic firelight wash bouncing inside the brick dome
  const lightX = x + w * (0.5 + Math.sin(t * 3.8) * 0.025);
  const lightY = y + h * 0.74;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const domeGlow = ctx.createRadialGradient(lightX, lightY, w * 0.03, lightX, lightY - h * 0.14, w * (0.64 + energy * 0.22));
  domeGlow.addColorStop(0, `rgba(255, 178, 68, ${Math.min(0.85, 0.34 * energy * flicker)})`);
  domeGlow.addColorStop(0.36, `rgba(236, 92, 16, ${Math.min(0.75, 0.3 * energy * flicker)})`);
  domeGlow.addColorStop(0.72, `rgba(142, 28, 5, ${Math.min(0.55, 0.22 * energy * flicker)})`);
  domeGlow.addColorStop(1, 'rgba(40, 6, 1, 0)');
  ctx.fillStyle = domeGlow;
  ctx.fillRect(x, y, w, h);
  ctx.restore();

  // Glowing coal & ash ember bed tucked naturally inside the brick walls (no hard side edges)
  const bedY = y + h * 0.87;
  const bedGrad = ctx.createRadialGradient(x + w * 0.5, bedY, w * 0.04, x + w * 0.5, bedY, w * 0.48);
  bedGrad.addColorStop(0, `rgba(255, 176, 68, ${Math.min(0.92, 0.32 + energy * 0.42 * flicker)})`);
  bedGrad.addColorStop(0.42, `rgba(218, 62, 10, ${Math.min(0.86, 0.36 + energy * 0.34 * flicker)})`);
  bedGrad.addColorStop(0.76, 'rgba(64, 14, 4, 0.65)');
  bedGrad.addColorStop(1, 'rgba(20, 6, 2, 0)');
  ctx.fillStyle = bedGrad;
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, bedY + h * 0.02, w * 0.48, h * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pulsing individual hot coals inside the bed
  for (let i = 0; i < 16; i++) {
    const cx = x + w * (0.2 + (i / 15) * 0.6 + Math.sin(i * 4.3) * 0.018);
    const cy = y + h * (0.85 + Math.sin(i * 2.9) * 0.06);
    const pulse = 0.55 + 0.45 * Math.sin(t * (1.8 + (i % 5) * 0.45) + i * 1.7);
    const r = w * (0.026 + (i % 3) * 0.01);
    const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const alpha = (0.28 + energy * 0.36) * pulse;
    cg.addColorStop(0, `rgba(255, 214, 112, ${Math.min(0.92, alpha * 1.15)})`);
    cg.addColorStop(0.45, `rgba(245, 82, 12, ${Math.min(0.84, alpha)})`);
    cg.addColorStop(1, 'rgba(80, 10, 2, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.35, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Interactive stir ripple across the ash bed
  for (let i = stirRipples.length - 1; i >= 0; i--) {
    const rp = stirRipples[i];
    rp.age += dt;
    if (rp.age >= rp.maxAge) {
      stirRipples.splice(i, 1);
      continue;
    }
    const p = rp.age / rp.maxAge;
    const rx = sx(rp.x);
    const ry = sy(rp.y);
    const rad = w * (0.06 + p * 0.32);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 198, 92, ${(1 - p) * 0.5 * rp.power})`;
    ctx.lineWidth = Math.max(1.2, (1 - p) * 4);
    ctx.beginPath();
    ctx.ellipse(rx, ry, rad, rad * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Softly blurred painterly flame height
  const heightScale = 0.4 + smoothIntensity * 0.66 + stirEnergy * 0.28;
  const blurBack = Math.max(1.5, w * 0.011);
  const blurMid = Math.max(1.0, w * 0.007);

  // Back flames (warm blazing wall behind the crossed birch & oak logs)
  renderFlameGroup(
    BACK_FLAMES,
    w,
    h,
    heightScale,
    t,
    energy,
    0.89,
    Math.min(0.92, 0.46 + energy * 0.36),
    0.65 + energy * 0.22,
    blurBack
  );
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.min(0.95, 0.62 + energy * 0.28);
  ctx.drawImage(flameCanvas, x, y, w, h);
  ctx.restore();

  // Micro log settle jolt on stir
  const joltY = Math.sin(t * 42) * logJolt * 1.6 * view.scale;
  const joltRot = Math.sin(t * 36) * logJolt * 0.012;

  // Back log sprite (crossed birch & oak) with grounded warm shadow tint so bark reads richly
  if (assets.logStack) {
    const lw = w * 0.68;
    const lh = lw * (assets.logStack.height / assets.logStack.width);
    const lx = x + w * 0.5;
    const ly = y + h * 0.8 + joltY * 0.6;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(joltRot);
    // Warm soft shadow underneath logs
    ctx.fillStyle = 'rgba(18, 6, 2, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, lh * 0.36, lw * 0.44, lh * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(assets.logStack, -lw * 0.5, -lh * 0.52, lw, lh);
    ctx.restore();
  }

  // Mid flame tongues weaving gently BETWEEN crossed logs and front oak log
  renderFlameGroup(
    MID_FLAMES,
    w,
    h,
    heightScale * 0.86,
    t + 1.1,
    energy,
    0.9,
    Math.min(0.84, 0.34 + energy * 0.34),
    0.72 + energy * 0.2,
    blurMid
  );
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.min(0.82, 0.45 + energy * 0.26);
  ctx.drawImage(flameCanvas, x, y, w, h);
  ctx.restore();

  // Front split oak log sprite resting low on the glowing coals (stays rich & legible!)
  if (assets.logFront) {
    const lw = w * 0.55;
    const lh = lw * (assets.logFront.height / assets.logFront.width);
    const lx = x + w * 0.52;
    const ly = y + h * 0.895 + joltY;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(-0.16 - joltRot * 1.1);
    ctx.fillStyle = 'rgba(16, 5, 2, 0.56)';
    ctx.beginPath();
    ctx.ellipse(0, lh * 0.38, lw * 0.46, lh * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(assets.logFront, -lw * 0.5, -lh * 0.5, lw, lh);
    ctx.restore();
  }

  // Subtle low amber licking flames along the bottom front crevice (doesn't bleach the log face!)
  renderFlameGroup(
    FRONT_FLAMES,
    w,
    h,
    0.45 + heightScale * 0.42,
    t + 2.4,
    energy,
    0.96,
    Math.min(0.68, 0.26 + energy * 0.28),
    0.78,
    blurMid
  );
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = Math.min(0.58, 0.3 + energy * 0.22);
  ctx.drawImage(flameCanvas, x, y, w, h);
  ctx.restore();

  // Bright rising embers inside the firebox
  const targetEmbers = Math.round(24 + smoothIntensity * 34 + stirEnergy * 26);
  if (embers.length < targetEmbers && Math.random() < (0.35 + smoothIntensity * 0.55)) {
    spawnEmber(0);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = embers.length - 1; i >= 0; i--) {
    const e = embers[i];
    e.life += dt;
    if (e.life >= e.maxLife || e.v < -0.05) {
      embers.splice(i, 1);
      continue;
    }
    e.u += (e.vu + Math.sin(t * 5.2 + e.phase) * 0.12) * dt;
    e.v += e.vv * (0.85 + smoothIntensity * 0.45) * dt;
    e.vu *= 0.975;

    const p = e.life / e.maxLife;
    const alpha = Math.sin(p * Math.PI) * (0.65 + e.hot * 0.35);
    const ex = x + e.u * w;
    const ey = y + e.v * h;
    const er = e.size * Math.max(0.7, view.scale * 1.1) * (1 - p * 0.4);

    ctx.fillStyle = e.hot > 0.55
      ? `rgba(255, 224, 118, ${alpha})`
      : `rgba(255, 126, 28, ${alpha})`;
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Soft curved inner-arch vignette so flames tuck deeply inside the brick mouth
  const archShade = ctx.createRadialGradient(
    x + w * 0.5,
    y + h * 0.62,
    w * 0.24,
    x + w * 0.5,
    y + h * 0.56,
    w * 0.62
  );
  archShade.addColorStop(0, 'rgba(0,0,0,0)');
  archShade.addColorStop(0.78, 'rgba(20, 8, 2, 0.18)');
  archShade.addColorStop(1, 'rgba(12, 4, 1, 0.52)');
  ctx.fillStyle = archShade;
  ctx.fillRect(x, y, w, h);

  ctx.restore();
}

function drawBakeryAtmosphere(t, dt) {
  const fb = LAYOUT.firebox;
  const fireCx = sx(fb.x + fb.w * 0.5);
  const fireCy = sy(fb.y + fb.h * 0.72);
  const energy = Math.min(1.5, 0.25 + smoothIntensity * 0.82 + stirEnergy * 0.58);
  const flicker =
    0.9 +
    Math.sin(t * 6.4) * 0.048 +
    Math.sin(t * 14.3) * 0.032 +
    Math.cos(t * 21.7) * 0.018;

  // 1. Warm amber glow washing out over the brick arch, stone apron, peel, and gingerbread island
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const nearRadius = sw(0.32 + smoothIntensity * 0.12 + stirEnergy * 0.08);
  const nearGlow = ctx.createRadialGradient(fireCx, fireCy, sw(0.02), fireCx, fireCy, nearRadius);
  nearGlow.addColorStop(0, `rgba(255, 178, 72, ${Math.min(0.68, 0.24 * energy * flicker)})`);
  nearGlow.addColorStop(0.36, `rgba(255, 118, 28, ${Math.min(0.5, 0.18 * energy * flicker)})`);
  nearGlow.addColorStop(0.75, `rgba(180, 62, 10, ${Math.min(0.28, 0.09 * energy * flicker)})`);
  nearGlow.addColorStop(1, 'rgba(120, 32, 0, 0)');
  ctx.fillStyle = nearGlow;
  ctx.fillRect(0, 0, view.w, view.h);

  // Broader cozy golden wash touching the bakery counters & gingerbread house
  const roomRadius = sw(0.68 + smoothIntensity * 0.16);
  const roomGlow = ctx.createRadialGradient(fireCx, fireCy, sw(0.05), fireCx + sw(0.14), fireCy + sh(0.04), roomRadius);
  roomGlow.addColorStop(0, `rgba(255, 160, 64, ${Math.min(0.26, 0.11 * energy * flicker)})`);
  roomGlow.addColorStop(0.55, `rgba(225, 102, 24, ${Math.min(0.16, 0.065 * energy * flicker)})`);
  roomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = roomGlow;
  ctx.fillRect(0, 0, view.w, view.h);

  // Subtle floor hearthstone bounce
  const floorY = sy(0.86);
  const floorGlow = ctx.createRadialGradient(fireCx + sw(0.02), floorY, sw(0.02), fireCx + sw(0.04), floorY, sw(0.26));
  floorGlow.addColorStop(0, `rgba(255, 152, 54, ${Math.min(0.28, 0.13 * energy * flicker)})`);
  floorGlow.addColorStop(1, 'rgba(255, 120, 30, 0)');
  ctx.fillStyle = floorGlow;
  ctx.fillRect(0, sy(0.68), view.w, sh(0.32));

  // Twinkling fairy-light halos along the mantel and window sill
  for (const bulb of FAIRY_LIGHTS) {
    const twinkle = 0.62 + 0.38 * Math.sin(t * 2.4 + bulb.phase);
    const bx = sx(bulb.x);
    const by = sy(bulb.y);
    const br = sw(0.016 + twinkle * 0.008);
    const bg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    bg.addColorStop(0, `rgba(255, 244, 200, ${0.42 * twinkle})`);
    bg.addColorStop(0.35, `rgba(255, 188, 78, ${0.22 * twinkle})`);
    bg.addColorStop(1, 'rgba(255, 140, 32, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Interactive twist: Graceful curling bakery steam ribbons (controlled by oven-intensity slider)
  const targetSteam = Math.round(4 + smoothIntensity * 22 + stirEnergy * 9);
  if (steamCurls.length < targetSteam && Math.random() < (0.08 + smoothIntensity * 0.34 + stirEnergy * 0.16)) {
    spawnSteam(0);
  }

  const steamStrength = 0.08 + smoothIntensity * 0.28 + stirEnergy * 0.1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = steamCurls.length - 1; i >= 0; i--) {
    const st = steamCurls[i];
    st.life += dt;
    if (st.life >= st.maxLife) {
      steamCurls.splice(i, 1);
      continue;
    }
    const speedMult = 0.65 + smoothIntensity * 0.72;
    st.x += st.vx * dt * speedMult;
    st.y += st.vy * dt * speedMult;

    const p = st.life / st.maxLife;
    const fade = Math.sin(p * Math.PI);
    const len = sh(st.length * (0.75 + p * 0.6));
    const bx = sx(st.x);
    const by = sy(st.y);
    const curl1 = Math.sin(t * 2.1 + st.phase + p * 4.5) * sw(st.curlAmp * (0.8 + p * 0.7));
    const curl2 = Math.cos(t * 1.7 + st.phase + p * 3.8) * sw(st.curlAmp * (0.9 + p * 0.8));

    const alpha = fade * steamStrength * (st.fromOven ? 1.0 : 0.55);
    const lineGrad = ctx.createLinearGradient(bx, by + len * 0.25, bx + curl2 * 0.8, by - len);
    lineGrad.addColorStop(0, 'rgba(255, 224, 178, 0)');
    lineGrad.addColorStop(0.28, `rgba(255, 232, 198, ${alpha})`);
    lineGrad.addColorStop(0.7, `rgba(255, 244, 224, ${alpha * 0.65})`);
    lineGrad.addColorStop(1, 'rgba(255, 248, 236, 0)');

    // Wide soft outer halo stroke
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = Math.max(2, sw(st.thickness * (1.2 + p * 0.9)));
    ctx.beginPath();
    ctx.moveTo(bx, by + len * 0.15);
    ctx.bezierCurveTo(
      bx + curl1,
      by - len * 0.22,
      bx - curl1 * 0.9,
      by - len * 0.62,
      bx + curl2 * 0.7,
      by - len
    );
    ctx.stroke();

    // Fine delicate inner curling silk thread
    ctx.strokeStyle = `rgba(255, 248, 232, ${alpha * 0.42})`;
    ctx.lineWidth = Math.max(1, sw(st.thickness * 0.36));
    ctx.stroke();
  }
  ctx.restore();

  // 3. Escaping golden sparks drifting out past the arch lip when stirred!
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = outEmbers.length - 1; i >= 0; i--) {
    const oe = outEmbers[i];
    oe.life += dt;
    if (oe.life >= oe.maxLife) {
      outEmbers.splice(i, 1);
      continue;
    }
    oe.x += (oe.vx + Math.sin(t * 6.5 + oe.phase) * 0.018) * dt;
    oe.y += oe.vy * dt;
    oe.vx *= 0.985;
    oe.vy += 0.018 * dt;

    const p = oe.life / oe.maxLife;
    const a = (1 - p) * 0.92;
    const ex = sx(oe.x);
    const ey = sy(oe.y);
    const er = oe.size * Math.max(0.8, view.scale * 1.15) * (1 - p * 0.45);
    const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, er * 2.4);
    eg.addColorStop(0, `rgba(255, 238, 164, ${a})`);
    eg.addColorStop(0.45, `rgba(255, 138, 38, ${a * 0.7})`);
    eg.addColorStop(1, 'rgba(255, 90, 12, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, er * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Tiny warm flour/sugar dust motes drifting peacefully through the room
  ctx.save();
  for (const m of dustMotes) {
    m.x += (m.vx + Math.sin(t * 0.5 + m.phase) * 0.003) * dt;
    m.y += m.vy * dt;
    if (m.y < -0.02) {
      m.y = 1.02;
      m.x = Math.random();
    }
    if (m.x < -0.02) m.x = 1.02;
    if (m.x > 1.02) m.x = -0.02;

    const twinkle = 0.5 + 0.5 * Math.sin(t * 1.8 + m.phase);
    const alpha = m.alpha * twinkle * (0.65 + smoothIntensity * 0.45);
    ctx.fillStyle = `rgba(255, 235, 198, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx(m.x), sy(m.y), m.r * Math.max(0.8, view.scale * 0.9), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Subtle cozy evening mood grade: deeper shadow at low simmer, radiant warmth at roaring bake
function drawMoodTint() {
  const darkAmt = Math.max(0.04, 0.34 - smoothIntensity * 0.32 - stirEnergy * 0.12);
  ctx.fillStyle = `rgba(18, 9, 6, ${darkAmt})`;
  ctx.fillRect(0, 0, view.w, view.h);
}

let lastTime = performance.now();
function render(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const t = now * 0.001;

  // Smoothly ease oven intensity & decay stir burst
  smoothIntensity += (intensity - smoothIntensity) * Math.min(1, dt * 6);
  stirEnergy = Math.max(0, stirEnergy - dt * 0.42);
  logJolt = Math.max(0, logJolt - dt * 2.8);

  // Clear backdrop
  ctx.fillStyle = '#140a06';
  ctx.fillRect(0, 0, view.w, view.h);

  // 1. Exterior snowy winter village seen through transparent window panes
  drawWindowExterior(t, dt);

  // 2. Interior brick dome, glowing coals, logs, flames, and rising firebox embers
  drawFireboxInterior(t, dt);

  // 3. Foreground illustrated bakery scene (with transparent firebox & window cutouts)
  if (assets.scene) {
    ctx.drawImage(
      assets.scene,
      view.ox,
      view.oy,
      LAYOUT.width * view.scale,
      LAYOUT.height * view.scale
    );
  }

  // 4. Warm amber bounce light, twinkling fairy lights, rising steam curls, sparks & flour motes
  drawBakeryAtmosphere(t, dt);

  // 5. Gentle slumber tint at very low oven intensity
  drawMoodTint();

  requestAnimationFrame(render);
}

// --- Controls & Auto-hide ---

function updateOvenUI(val) {
  const pct = Math.round(val * 100);
  ovenSlider.style.setProperty('--fill', `${pct}%`);
  let label = 'Simmer';
  if (pct >= 80) label = 'Roaring';
  else if (pct >= 52) label = 'Baking';
  else if (pct >= 26) label = 'Toasty';
  ovenReadout.textContent = label;
}

function setIntensity(normVal) {
  intensity = Math.max(0, Math.min(1, normVal));
  audio.setIntensity(intensity);
  updateOvenUI(intensity);
}

function showControls(keepAwake = false) {
  dockEl.classList.remove('is-hidden');
  titleEl.classList.remove('is-hidden');
  clearTimeout(uiHideTimer);
  if (!keepAwake && !dockHovered && !sliderActive) {
    uiHideTimer = setTimeout(() => {
      dockEl.classList.add('is-hidden');
      titleEl.classList.add('is-hidden');
    }, 3600);
  }
}

function hideHintSoon(ms = 4200) {
  clearTimeout(hintHideTimer);
  hintHideTimer = setTimeout(() => {
    hintEl.classList.add('is-hidden');
  }, ms);
}

async function toggleAudio() {
  const on = await audio.toggle();
  btnAudio.classList.toggle('is-active', on);
  btnAudio.setAttribute('aria-pressed', String(on));
  iconAudioOff.hidden = on;
  iconAudioOn.hidden = !on;
  showControls();
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    // Fullscreen may be unavailable in restricted contexts
  }
  showControls();
}

function syncFullscreenIcon() {
  const isFs = Boolean(document.fullscreenElement);
  btnFullscreen.classList.toggle('is-active', isFs);
  btnFullscreen.setAttribute('aria-pressed', String(isFs));
  iconFsEnter.hidden = isFs;
  iconFsExit.hidden = !isFs;
}

// Event bindings
btnAudio.addEventListener('click', toggleAudio);
btnFullscreen.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', syncFullscreenIcon);

btnStir.addEventListener('click', () => {
  const fb = LAYOUT.firebox;
  stirAt(fb.x + fb.w * 0.5, fb.y + fb.h * 0.8, 1.05, true);
  hintEl.classList.add('is-hidden');
  showControls();
});

ovenSlider.addEventListener('input', (e) => {
  setIntensity(Number(e.target.value) / 100);
  showControls(true);
});

ovenSlider.addEventListener('pointerdown', () => {
  sliderActive = true;
  clearTimeout(uiHideTimer);
});
window.addEventListener('pointerup', () => {
  if (sliderActive) {
    sliderActive = false;
    showControls();
  }
});

dockEl.addEventListener('pointerenter', () => {
  dockHovered = true;
  clearTimeout(uiHideTimer);
  showControls(true);
});
dockEl.addEventListener('pointerleave', () => {
  dockHovered = false;
  showControls();
});

// Click/tap/drag canvas to stir embers
canvas.addEventListener('pointerdown', (e) => {
  pointerDown = true;
  canvas.classList.add('is-stirring');
  const p = clientToNorm(e.clientX, e.clientY);
  lastStirX = e.clientX;
  lastStirY = e.clientY;
  stirAt(p.x, p.y, 1.0, true);
  hintEl.classList.add('is-hidden');
  showControls();
});

window.addEventListener('pointermove', (e) => {
  showControls();
  if (!pointerDown) return;
  const dist = Math.hypot(e.clientX - lastStirX, e.clientY - lastStirY);
  if (dist > 22) {
    lastStirX = e.clientX;
    lastStirY = e.clientY;
    const p = clientToNorm(e.clientX, e.clientY);
    stirAt(p.x, p.y, 0.58, true);
  }
});

window.addEventListener('pointerup', () => {
  pointerDown = false;
  canvas.classList.remove('is-stirring');
});

window.addEventListener('pointercancel', () => {
  pointerDown = false;
  canvas.classList.remove('is-stirring');
});

window.addEventListener('keydown', (e) => {
  if (e.target === ovenSlider) return;
  showControls();
  if (e.code === 'Space') {
    e.preventDefault();
    const fb = LAYOUT.firebox;
    stirAt(fb.x + fb.w * 0.5, fb.y + fb.h * 0.8, 1.05, true);
    hintEl.classList.add('is-hidden');
  } else if (e.key === 'm' || e.key === 'M') {
    toggleAudio();
  } else if (e.key === 'f' || e.key === 'F') {
    toggleFullscreen();
  }
});

window.addEventListener('resize', resize);

// Boot immediately into the fireplace — zero login, zero popups!
async function boot() {
  resize();
  initParticles();
  updateOvenUI(intensity);
  audio.setIntensity(intensity);
  showControls();
  hideHintSoon(5000);
  requestAnimationFrame(render);

  const [scene, winter, fireboxBack, logStack, logFront] = await Promise.all([
    loadImage('assets/bakery-scene.webp'),
    loadImage('assets/winter-outside.webp'),
    loadImage('assets/firebox-back.webp'),
    loadImage('assets/log-stack.webp'),
    loadImage('assets/log-front.webp'),
  ]);
  assets.scene = scene;
  assets.winter = winter;
  assets.fireboxBack = fireboxBack;
  assets.logStack = logStack;
  assets.logFront = logFront;
}

boot().catch((err) => {
  console.error('Failed to load fireplace assets:', err);
});
