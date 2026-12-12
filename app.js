// ============================================================
//  Pixlu — pure client-side pixel art studio
// ============================================================

const DEFAULTS = {
  pixelSize: 12,
  outputRes: 832,
  colorDepth: 128,
  contrast: 140,
  saturation: 110,
  dither: 'floyd',
  style: 'grid',
};

const PRESETS = {
  retro8:  { pixelSize: 10, outputRes: 512, colorDepth: 16, contrast: 120, saturation: 140, dither: 'ordered', style: 'classic' },
  gameboy: { pixelSize: 12, outputRes: 448, colorDepth: 8,  contrast: 130, saturation: 100, dither: 'floyd',   style: 'grid' },
  crisp16: { pixelSize: 6,  outputRes: 640, colorDepth: 48, contrast: 110, saturation: 120, dither: 'none',    style: 'classic' },
  poster:  { pixelSize: 8,  outputRes: 512, colorDepth: 20, contrast: 140, saturation: 190, dither: 'none',    style: 'rounded' },
};

const state = {
  sourceImage: null,
  sourceName: '',
  ...DEFAULTS,
  lastPalette: [],
  compareMode: 'off',
  splitPos: 50,
  isConverting: false,
  pendingConvert: false,
};

// --- DOM refs ---
const fileInput = document.getElementById('fileInput');
const dropZone = document.getElementById('dropZone');
const sourceCard = document.getElementById('sourceCard');
const thumbPreview = document.getElementById('thumbPreview');
const sourceNameEl = document.getElementById('sourceName');
const clearSourceBtn = document.getElementById('clearSourceBtn');

const downloadBtn = document.getElementById('downloadBtn');
const downloadScaledBtn = document.getElementById('downloadScaledBtn');

const canvasStage = document.getElementById('canvasStage');
const outputCanvas = document.getElementById('outputCanvas');
const originalOverlay = document.getElementById('originalOverlay');
const compareDivider = document.getElementById('compareDivider');
const workCanvas = document.getElementById('workCanvas');
const placeholder = document.getElementById('placeholder');

const progressBar = document.getElementById('progressBar');
const progressFill = document.getElementById('progressFill');
const paletteSection = document.getElementById('paletteSection');
const paletteStrip = document.getElementById('paletteStrip');
const paletteCount = document.getElementById('paletteCount');
const toastEl = document.getElementById('toast');

const compareOffBtn = document.getElementById('compareOffBtn');
const compareSplitBtn = document.getElementById('compareSplitBtn');
const peekOriginalBtn = document.getElementById('peekOriginalBtn');

const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
const octx = outputCanvas.getContext('2d');
const origCtx = originalOverlay.getContext('2d');

// --- Toast ---
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
}

// --- Debounced auto-convert ---
let autoTimer = null;
function scheduleAutoConvert() {
  if (!state.sourceImage) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => convert().catch(console.error), 140);
}

// --- Range inputs ---
const rangeConfigs = [
  { id: 'pixelSize',  key: 'pixelSize',  display: 'pixelSizeVal',  fmt: v => `${v}px` },
  { id: 'outputRes',  key: 'outputRes',  display: 'outputResVal',  fmt: v => `${v}px` },
  { id: 'colorDepth', key: 'colorDepth', display: 'colorDepthVal', fmt: v => `${v}` },
  { id: 'contrast',   key: 'contrast',   display: 'contrastVal',   fmt: v => `${(v / 100).toFixed(1)}×` },
  { id: 'saturation', key: 'saturation', display: 'saturationVal', fmt: v => `${(v / 100).toFixed(1)}×` },
];

function paintRange(el) {
  const min = parseFloat(el.min);
  const max = parseFloat(el.max);
  const pct = max === min ? 0 : ((parseFloat(el.value) - min) / (max - min)) * 100;
  el.style.setProperty('--pct', pct + '%');
}

function syncControlsFromState() {
  rangeConfigs.forEach(({ id, key, display, fmt }) => {
    const el = document.getElementById(id);
    const lbl = document.getElementById(display);
    el.value = state[key];
    lbl.textContent = fmt(state[key]);
    paintRange(el);
  });
  document.querySelectorAll('[data-style]').forEach(btn => {
    const on = btn.dataset.style === state.style;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  document.querySelectorAll('[data-dither]').forEach(btn => {
    const on = btn.dataset.dither === state.dither;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

rangeConfigs.forEach(({ id, key, display, fmt }) => {
  const el = document.getElementById(id);
  const lbl = document.getElementById(display);
  el.addEventListener('input', () => {
    state[key] = parseFloat(el.value);
    lbl.textContent = fmt(el.value);
    paintRange(el);
    clearActivePreset();
    scheduleAutoConvert();
  });
  el.addEventListener('dblclick', () => {
    state[key] = DEFAULTS[key];
    el.value = DEFAULTS[key];
    lbl.textContent = fmt(DEFAULTS[key]);
    paintRange(el);
    clearActivePreset();
    scheduleAutoConvert();
    showToast(`Reset to ${fmt(DEFAULTS[key])}`);
  });
});

document.querySelectorAll('[data-style]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-style]').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-pressed', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    state.style = btn.dataset.style;
    clearActivePreset();
    scheduleAutoConvert();
  });
});

document.querySelectorAll('[data-dither]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-dither]').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-pressed', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    state.dither = btn.dataset.dither;
    clearActivePreset();
    scheduleAutoConvert();
  });
});

// --- Presets ---
function clearActivePreset() {
  document.querySelectorAll('[data-preset]').forEach(p => {
    p.classList.remove('active');
    p.setAttribute('aria-pressed', 'false');
  });
}

document.querySelectorAll('[data-preset]').forEach(btn => {
  btn.addEventListener('click', () => {
    const preset = PRESETS[btn.dataset.preset];
    if (!preset) return;
    Object.assign(state, preset);
    syncControlsFromState();
    clearActivePreset();
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    if (state.sourceImage) convert().catch(console.error);
  });
});

document.getElementById('resetBtn').addEventListener('click', () => {
  Object.assign(state, DEFAULTS);
  syncControlsFromState();
  clearActivePreset();
  if (state.sourceImage) convert().catch(console.error);
  showToast('Reset to defaults');
});

document.addEventListener('keydown', e => {
  if (!state.sourceImage) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT') return;
  if (e.code === 'Space' && !e.repeat) {
    e.preventDefault();
    state.compareMode = 'peek';
    updateCompareView();
  }
});

document.addEventListener('keyup', e => {
  if (e.code === 'Space' && state.compareMode === 'peek') {
    state.compareMode = 'off';
    updateCompareView();
  }
});

// --- File & Image Loading ---
function setSourceImage(img, name = 'image.png', dataUrl = null) {
  state.sourceImage = img;
  state.sourceName = name;
  thumbPreview.src = dataUrl || img.src;
  sourceNameEl.textContent = name;
  sourceCard.classList.add('visible');
  placeholder.style.display = 'none';
  document.body.classList.add('has-image');
  convert().catch(console.error);
}

function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Unsupported file type');
    return;
  }
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => setSourceImage(img, file.name, e.target.result);
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearSource() {
  state.sourceImage = null;
  sourceCard.classList.remove('visible');
  canvasStage.classList.remove('visible');
  placeholder.style.display = '';
  document.body.classList.remove('has-image');
  paletteSection.classList.remove('visible');
  document.getElementById('metaGrid').textContent = '—';
  document.getElementById('metaColors').textContent = '—';
  document.getElementById('metaSize').textContent = '—';
  downloadBtn.disabled = true;
  downloadScaledBtn.disabled = true;
  setToolbarEnabled(false);
  fileInput.value = '';
}

clearSourceBtn.addEventListener('click', clearSource);
fileInput.addEventListener('change', e => loadFile(e.target.files[0]));
dropZone.addEventListener('click', e => {
  if (state.sourceImage || e.target.closest('button')) return;
  fileInput.click();
});
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  loadFile(e.dataTransfer.files[0]);
});

// --- Sample Artworks (3 procedural scenes, random pick) ---
const SAMPLE_SCENES = [
  {
    name: 'sample_sunset.png',
    draw(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, 310);
      sky.addColorStop(0, '#0f0c29');
      sky.addColorStop(0.45, '#5b21b6');
      sky.addColorStop(0.78, '#ff4d6d');
      sky.addColorStop(1, '#ffbe0b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      for (let i = 0; i < 45; i++) {
        const sx = (Math.sin(i * 73.1) * 0.5 + 0.5) * w;
        const sy = (Math.cos(i * 41.7) * 0.5 + 0.5) * 165;
        ctx.fillRect(sx, sy, i % 4 === 0 ? 2 : 1.5, i % 4 === 0 ? 2 : 1.5);
      }

      const sun = ctx.createLinearGradient(0, 100, 0, 290);
      sun.addColorStop(0, '#fff3b0');
      sun.addColorStop(0.55, '#ff7b00');
      sun.addColorStop(1, '#ff0054');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(320, 210, 92, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#240046';
      ctx.beginPath();
      ctx.moveTo(0, 305); ctx.lineTo(120, 225); ctx.lineTo(245, 280);
      ctx.lineTo(395, 210); ctx.lineTo(525, 275); ctx.lineTo(640, 230);
      ctx.lineTo(640, 310); ctx.lineTo(0, 310); ctx.closePath(); ctx.fill();

      const sea = ctx.createLinearGradient(0, 310, 0, h);
      sea.addColorStop(0, '#3c096c');
      sea.addColorStop(0.5, '#190530');
      sea.addColorStop(1, '#070212');
      ctx.fillStyle = sea;
      ctx.fillRect(0, 310, w, h - 310);

      for (let y = 318; y < h; y += 11) {
        const t = (y - 310) / (h - 310);
        const rw = 160 * (1 - t * 0.55);
        ctx.fillStyle = y % 22 === 0 ? '#ffbe0b' : '#ff4d6d';
        ctx.fillRect(320 - rw / 2 + Math.sin(y) * 10, y, rw, 3);
      }

      ctx.fillStyle = '#090314';
      ctx.beginPath();
      ctx.moveTo(0, 345); ctx.lineTo(115, 315); ctx.lineTo(145, 355); ctx.lineTo(180, 480); ctx.lineTo(0, 480); ctx.closePath(); ctx.fill();
      ctx.fillRect(88, 255, 16, 65);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(91, 245, 10, 10);
    },
  },
  {
    name: 'sample_aurora_peaks.png',
    draw(ctx, w, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, 310);
      sky.addColorStop(0, '#02050d');
      sky.addColorStop(1, '#0b1d2c');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const aurora = ctx.createLinearGradient(0, 40, 0, 220);
      aurora.addColorStop(0, 'rgba(6, 214, 160, 0)');
      aurora.addColorStop(0.4, 'rgba(6, 214, 160, 0.72)');
      aurora.addColorStop(0.75, 'rgba(56, 189, 248, 0.55)');
      aurora.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = aurora;
      ctx.beginPath();
      ctx.moveTo(0, 150);
      ctx.bezierCurveTo(160, 40, 300, 190, 470, 75);
      ctx.bezierCurveTo(540, 35, 600, 110, 640, 85);
      ctx.lineTo(640, 220); ctx.lineTo(0, 220); ctx.closePath(); ctx.fill();

      // Faceted snow peaks
      const peaks = [
        [0, 315, 150, 145, 310, 315],
        [180, 315, 355, 115, 530, 315],
        [410, 315, 560, 160, 640, 250],
      ];
      peaks.forEach(([x1, y1, px, py, x2, y2]) => {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(px, py); ctx.lineTo(x2, y2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 36, py + 48); ctx.lineTo(px, py + 36); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#64748b';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 42, py + 52); ctx.lineTo(px, py + 36); ctx.closePath(); ctx.fill();
      });

      // Pine ridge
      ctx.fillStyle = '#07111a';
      ctx.fillRect(0, 310, w, 170);
      for (let x = 10; x < w; x += 22) {
        const th = 28 + (Math.abs(Math.sin(x)) * 22);
        ctx.beginPath(); ctx.moveTo(x, 315); ctx.lineTo(x + 10, 315 - th); ctx.lineTo(x + 20, 315); ctx.closePath(); ctx.fill();
      }

      const lake = ctx.createLinearGradient(0, 325, 0, h);
      lake.addColorStop(0, '#0f293a');
      lake.addColorStop(1, '#040a12');
      ctx.fillStyle = lake;
      ctx.fillRect(0, 325, w, h - 325);

      ctx.fillStyle = 'rgba(6, 214, 160, 0.38)';
      for (let y = 340; y < h; y += 14) {
        ctx.fillRect(140 + Math.sin(y) * 35, y, 220, 4);
      }
    },
  },
];

let lastSampleIdx = -1;
function loadSampleArtwork() {
  lastSampleIdx = (lastSampleIdx + 1) % SAMPLE_SCENES.length;
  const scene = SAMPLE_SCENES[lastSampleIdx];

  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 480;
  const ctx = c.getContext('2d');
  scene.draw(ctx, c.width, c.height);

  const url = c.toDataURL('image/png');
  const img = new Image();
  img.onload = () => setSourceImage(img, scene.name, url);
  img.src = url;
}

document.getElementById('placeholderSampleBtn').addEventListener('click', loadSampleArtwork);
document.getElementById('placeholderBrowseBtn').addEventListener('click', () => fileInput.click());

// --- Clipboard Paste ---
document.addEventListener('paste', e => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        loadFile(file);
        showToast('Pasted image');
      }
      break;
    }
  }
});

// --- Progress ---
function setProgress(pct) {
  progressBar.classList.add('visible');
  progressFill.style.width = pct + '%';
}

// ============================================================
//  CORE: K-Means color quantization
// ============================================================
function quantizeColors(pixels, k, maxIter = 20) {
  const n = pixels.length / 4;
  if (n === 0) return [[0, 0, 0]];
  const actualK = Math.min(k, n);
  const centroids = [];

  const idx = Math.floor(Math.random() * n) * 4;
  centroids.push([pixels[idx], pixels[idx + 1], pixels[idx + 2]]);

  for (let c = 1; c < actualK; c++) {
    let distSum = 0;
    const dists = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const pi = i * 4;
      let minD = Infinity;
      for (const cent of centroids) {
        const d = colorDistSq(pixels[pi], pixels[pi + 1], pixels[pi + 2], cent[0], cent[1], cent[2]);
        if (d < minD) minD = d;
      }
      dists[i] = minD;
      distSum += minD;
    }
    let r = Math.random() * distSum;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) {
        const pi = i * 4;
        centroids.push([pixels[pi], pixels[pi + 1], pixels[pi + 2]]);
        break;
      }
    }
    if (centroids.length <= c) centroids.push([pixels[0], pixels[1], pixels[2]]);
  }

  const assignments = new Int32Array(n);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      const pi = i * 4;
      let best = 0, bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = colorDistSq(pixels[pi], pixels[pi + 1], pixels[pi + 2], centroids[c][0], centroids[c][1], centroids[c][2]);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (assignments[i] !== best) { assignments[i] = best; changed = true; }
    }
    if (!changed) break;
    const sums = Array.from({ length: actualK }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const pi = i * 4;
      const c = assignments[i];
      sums[c][0] += pixels[pi];
      sums[c][1] += pixels[pi + 1];
      sums[c][2] += pixels[pi + 2];
      sums[c][3]++;
    }
    for (let c = 0; c < actualK; c++) {
      if (sums[c][3] > 0) {
        centroids[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
      }
    }
  }
  return centroids.map(c => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])]);
}

function colorDistSq(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return dr * dr + dg * dg * 1.5 + db * db * 0.8;
}

function nearestColor(r, g, b, palette) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const d = colorDistSq(r, g, b, palette[i][0], palette[i][1], palette[i][2]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return palette[best];
}

function applyAdjustments(imageData, contrast, saturation) {
  const d = imageData.data;
  const cf = contrast / 100;
  const sf = saturation / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    r = ((r / 255 - 0.5) * cf + 0.5) * 255;
    g = ((g / 255 - 0.5) * cf + 0.5) * 255;
    b = ((b / 255 - 0.5) * cf + 0.5) * 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * sf;
    g = lum + (g - lum) * sf;
    b = lum + (b - lum) * sf;
    d[i]     = Math.max(0, Math.min(255, r));
    d[i + 1] = Math.max(0, Math.min(255, g));
    d[i + 2] = Math.max(0, Math.min(255, b));
  }
  return imageData;
}

function ditherOrdered(r, g, b, x, y, strength = 18) {
  const bayer = [
    [ 0, 48, 12, 60,  3, 51, 15, 63],
    [32, 16, 44, 28, 35, 19, 47, 31],
    [ 8, 56,  4, 52, 11, 59,  7, 55],
    [40, 24, 36, 20, 43, 27, 39, 23],
    [ 2, 50, 14, 62,  1, 49, 13, 61],
    [34, 18, 46, 30, 33, 17, 45, 29],
    [10, 58,  6, 54,  9, 57,  5, 53],
    [42, 26, 38, 22, 41, 25, 37, 21]
  ];
  const t = (bayer[y % 8][x % 8] / 64 - 0.5) * strength;
  return [r + t, g + t, b + t];
}

function ditherFloydSteinberg(pixelData, w, h, palette) {
  const err = Array.from({ length: w * h }, () => [0, 0, 0]);
  const result = new Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const r = Math.max(0, Math.min(255, pixelData[i][0] + err[i][0]));
      const g = Math.max(0, Math.min(255, pixelData[i][1] + err[i][1]));
      const b = Math.max(0, Math.min(255, pixelData[i][2] + err[i][2]));
      const c = nearestColor(r, g, b, palette);
      result[i] = c;
      const er = r - c[0], eg = g - c[1], eb = b - c[2];
      const addErr = (nx, ny, f) => {
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          const ni = ny * w + nx;
          err[ni][0] += er * f; err[ni][1] += eg * f; err[ni][2] += eb * f;
        }
      };
      addErr(x + 1, y,     7 / 16);
      addErr(x - 1, y + 1, 3 / 16);
      addErr(x,     y + 1, 5 / 16);
      addErr(x + 1, y + 1, 1 / 16);
    }
  }
  return result;
}

// ============================================================
//  MAIN CONVERT
// ============================================================
async function convert() {
  if (!state.sourceImage) return;
  if (state.isConverting) {
    state.pendingConvert = true;
    return;
  }

  state.isConverting = true;

  try {
    setProgress(12);
    await sleep(6);

    const src = state.sourceImage;
    const ps = state.pixelSize;
    const outRes = state.outputRes;

    const maxSrc = 1200;
    let sw = src.width, sh = src.height;
    if (sw > maxSrc || sh > maxSrc) {
      const scale = maxSrc / Math.max(sw, sh);
      sw = Math.round(sw * scale);
      sh = Math.round(sh * scale);
    }

    workCanvas.width = sw;
    workCanvas.height = sh;
    wctx.clearRect(0, 0, sw, sh);
    wctx.drawImage(src, 0, 0, sw, sh);

    setProgress(28);
    await sleep(6);
    let imgData = wctx.getImageData(0, 0, sw, sh);
    imgData = applyAdjustments(imgData, state.contrast, state.saturation);
    wctx.putImageData(imgData, 0, 0);

    const aspect = sh / sw;
    const gridW = Math.max(4, Math.round(outRes / ps));
    const gridH = Math.max(4, Math.round(gridW * aspect));
    const blockSrcW = sw / gridW;
    const blockSrcH = sh / gridH;

    setProgress(44);
    await sleep(6);

    const blocks = [];
    const rawData = wctx.getImageData(0, 0, sw, sh).data;

    for (let by = 0; by < gridH; by++) {
      for (let bx = 0; bx < gridW; bx++) {
        const x0 = Math.floor(bx * blockSrcW);
        const y0 = Math.floor(by * blockSrcH);
        const x1 = Math.min(sw - 1, Math.floor((bx + 1) * blockSrcW));
        const y1 = Math.min(sh - 1, Math.floor((by + 1) * blockSrcH));
        let sr = 0, sg = 0, sb = 0, cnt = 0;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const idx = (y * sw + x) * 4;
            sr += rawData[idx];
            sg += rawData[idx + 1];
            sb += rawData[idx + 2];
            cnt++;
          }
        }
        blocks.push(cnt > 0 ? [sr / cnt, sg / cnt, sb / cnt] : [0, 0, 0]);
      }
    }

    setProgress(64);
    await sleep(6);

    const sampleEvery = Math.max(1, Math.floor(blocks.length / 2000));
    const sampleFlat = new Uint8ClampedArray(Math.ceil(blocks.length / sampleEvery) * 4);
    let si = 0;
    for (let i = 0; i < blocks.length; i += sampleEvery) {
      sampleFlat[si++] = blocks[i][0];
      sampleFlat[si++] = blocks[i][1];
      sampleFlat[si++] = blocks[i][2];
      sampleFlat[si++] = 255;
    }
    const palette = quantizeColors(sampleFlat, state.colorDepth);
    state.lastPalette = palette;

    setProgress(80);
    await sleep(6);

    let mappedBlocks;
    if (state.dither === 'floyd') {
      mappedBlocks = ditherFloydSteinberg(blocks, gridW, gridH, palette);
    } else if (state.dither === 'ordered') {
      mappedBlocks = blocks.map((b, i) => {
        const bx = i % gridW, by = Math.floor(i / gridW);
        const [r, g, bb] = ditherOrdered(b[0], b[1], b[2], bx, by, 18);
        return nearestColor(
          Math.max(0, Math.min(255, r)),
          Math.max(0, Math.min(255, g)),
          Math.max(0, Math.min(255, bb)),
          palette
        );
      });
    } else {
      mappedBlocks = blocks.map(b => nearestColor(b[0], b[1], b[2], palette));
    }

    setProgress(92);
    await sleep(6);

    const finalW = gridW * ps;
    const finalH = gridH * ps;
    outputCanvas.width = finalW;
    outputCanvas.height = finalH;
    octx.clearRect(0, 0, finalW, finalH);

    originalOverlay.width = finalW;
    originalOverlay.height = finalH;
    origCtx.clearRect(0, 0, finalW, finalH);
    origCtx.drawImage(src, 0, 0, finalW, finalH);

    const style = state.style;
    const gap = style === 'grid' ? 1 : 0;
    const blockSize = ps - gap;

    for (let by = 0; by < gridH; by++) {
      for (let bx = 0; bx < gridW; bx++) {
        const c = mappedBlocks[by * gridW + bx];
        octx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        const px = bx * ps + gap;
        const py = by * ps + gap;
        if (style === 'circles') {
          octx.beginPath();
          octx.arc(px + blockSize / 2, py + blockSize / 2, blockSize / 2 * 0.86, 0, Math.PI * 2);
          octx.fill();
        } else if (style === 'rounded') {
          roundRect(octx, px, py, blockSize, blockSize, blockSize * 0.28);
        } else {
          octx.fillRect(px, py, blockSize, blockSize);
        }
      }
    }

    if (style === 'grid') {
      octx.fillStyle = '#101114';
      for (let bx = 0; bx <= gridW; bx++) octx.fillRect(bx * ps, 0, 1, finalH);
      for (let by = 0; by <= gridH; by++) octx.fillRect(0, by * ps, finalW, 1);
    }

    placeholder.style.display = 'none';
    document.body.classList.add('has-image');
    canvasStage.classList.add('visible');
    updateCompareView();

    document.getElementById('metaGrid').textContent = `${gridW}×${gridH}`;
    document.getElementById('metaColors').textContent = palette.length;
    document.getElementById('metaSize').textContent = `${finalW}×${finalH}`;

    paletteSection.classList.add('visible');
    const basePaletteLabel = `Palette (${palette.length})`;
    paletteCount.textContent = basePaletteLabel;
    paletteStrip.innerHTML = '';
    palette.slice(0, 64).forEach(c => {
      const hex = rgbToHex(c[0], c[1], c[2]);
      const swEl = document.createElement('button');
      swEl.type = 'button';
      swEl.className = 'swatch';
      swEl.style.background = hex;
      swEl.title = hex;
      swEl.addEventListener('mouseenter', () => { paletteCount.textContent = `${basePaletteLabel} · ${hex}`; });
      swEl.addEventListener('mouseleave', () => { paletteCount.textContent = basePaletteLabel; });
      swEl.addEventListener('click', () => {
        navigator.clipboard?.writeText(hex);
        showToast(`Copied ${hex}`);
      });
      paletteStrip.appendChild(swEl);
    });

    setProgress(100);
    setTimeout(() => progressBar.classList.remove('visible'), 250);

    downloadBtn.disabled = false;
    downloadScaledBtn.disabled = false;
    setToolbarEnabled(true);
  } finally {
    state.isConverting = false;
    if (state.pendingConvert) {
      state.pendingConvert = false;
      convert().catch(console.error);
    }
  }
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// --- Viewport Toolbar ---
function setToolbarEnabled(enabled) {
  compareOffBtn.disabled = !enabled;
  compareSplitBtn.disabled = !enabled;
  peekOriginalBtn.disabled = !enabled;
}

function updateCompareView() {
  const pct = state.splitPos;
  if (state.compareMode === 'split') {
    originalOverlay.style.display = 'block';
    originalOverlay.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    compareDivider.style.display = 'block';
    compareDivider.style.left = `${pct}%`;
    canvasStage.classList.add('is-splitting');
  } else if (state.compareMode === 'peek') {
    originalOverlay.style.display = 'block';
    originalOverlay.style.clipPath = 'inset(0 0 0 0)';
    compareDivider.style.display = 'none';
    canvasStage.classList.remove('is-splitting');
  } else {
    originalOverlay.style.display = 'none';
    compareDivider.style.display = 'none';
    canvasStage.classList.remove('is-splitting');
  }
  compareOffBtn.classList.toggle('active', state.compareMode === 'off');
  compareSplitBtn.classList.toggle('active', state.compareMode === 'split');
  peekOriginalBtn.classList.toggle('active', state.compareMode === 'peek');
  compareOffBtn.setAttribute('aria-pressed', state.compareMode === 'off' ? 'true' : 'false');
  compareSplitBtn.setAttribute('aria-pressed', state.compareMode === 'split' ? 'true' : 'false');
  peekOriginalBtn.setAttribute('aria-pressed', state.compareMode === 'peek' ? 'true' : 'false');
}

compareOffBtn.addEventListener('click', () => { state.compareMode = 'off'; updateCompareView(); });
compareSplitBtn.addEventListener('click', () => { state.compareMode = 'split'; updateCompareView(); });

let isDraggingSplit = false;
function updateSplitFromClientX(clientX) {
  const rect = canvasStage.getBoundingClientRect();
  if (!rect.width) return;
  const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  state.splitPos = pct;
  updateCompareView();
}

canvasStage.addEventListener('pointerdown', e => {
  if (state.compareMode !== 'split') return;
  isDraggingSplit = true;
  canvasStage.setPointerCapture?.(e.pointerId);
  updateSplitFromClientX(e.clientX);
});

canvasStage.addEventListener('pointermove', e => {
  if (!isDraggingSplit || state.compareMode !== 'split') return;
  updateSplitFromClientX(e.clientX);
});

const stopSplitDrag = e => {
  if (!isDraggingSplit) return;
  isDraggingSplit = false;
  if (e?.pointerId !== undefined) {
    try { canvasStage.releasePointerCapture(e.pointerId); } catch {}
  }
};
canvasStage.addEventListener('pointerup', stopSplitDrag);
canvasStage.addEventListener('pointercancel', stopSplitDrag);

peekOriginalBtn.addEventListener('click', () => {
  state.compareMode = state.compareMode === 'peek' ? 'off' : 'peek';
  updateCompareView();
});

// --- Export ---
downloadBtn.addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'pixelart.png';
  a.href = outputCanvas.toDataURL('image/png');
  a.click();
});

downloadScaledBtn.addEventListener('click', () => {
  const scale = 4;
  const sc = document.createElement('canvas');
  sc.width = outputCanvas.width * scale;
  sc.height = outputCanvas.height * scale;
  const sctx = sc.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(outputCanvas, 0, 0, sc.width, sc.height);
  const a = document.createElement('a');
  a.download = 'pixelart_4x.png';
  a.href = sc.toDataURL('image/png');
  a.click();
});

// --- Page-wide drag & drop ---
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) loadFile(file);
});

const logoSource = new Image();
logoSource.src = 'favicon.png?v=2';

function paintLogoGrid() {
  const stage = document.getElementById('dropZone');
  const canvas = document.getElementById('logoCanvas');
  if (!stage || !canvas || !logoSource.complete || !logoSource.naturalWidth) return;
  const cols = logoSource.naturalWidth;
  const rows = logoSource.naturalHeight;
  const padX = parseFloat(getComputedStyle(stage).paddingLeft) || 0;
  const padY = parseFloat(getComputedStyle(stage).paddingTop) || 0;
  const innerW = Math.max(cols * 4, stage.clientWidth - padX * 2);
  const innerH = Math.max(rows * 4, stage.clientHeight - padY * 2 - 148);
  const cell = Math.max(4, Math.min(10, Math.floor(innerW / cols), Math.floor(innerH / rows)));
  const fill = Math.max(1, cell - 1);
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  canvas.style.width = canvas.width + 'px';
  canvas.style.height = canvas.height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const sample = document.createElement('canvas');
  sample.width = cols;
  sample.height = rows;
  const sctx = sample.getContext('2d');
  sctx.drawImage(logoSource, 0, 0, cols, rows);
  const data = sctx.getImageData(0, 0, cols, rows).data;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4;
      if (data[i + 3] < 128) continue;
      ctx.fillStyle = `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`;
      ctx.fillRect(x * cell + 1, y * cell + 1, fill, fill);
    }
  }
  stage.style.backgroundSize = `${cell}px ${cell}px`;
  canvas.style.transform = '';

  const emptyEl = document.getElementById('placeholder');
  const titleEl = emptyEl?.querySelector('.empty-title');
  const subEl = emptyEl?.querySelector('.empty-sub');
  const browseBtn = document.getElementById('placeholderBrowseBtn');
  const sampleBtn = document.getElementById('placeholderSampleBtn');
  if (emptyEl) {
    emptyEl.style.setProperty('--cell', `${cell}px`);
    if (titleEl) {
      titleEl.style.height = '';
      const th = Math.ceil(titleEl.offsetHeight / cell) * cell;
      titleEl.style.height = `${th}px`;
    }
    if (subEl) {
      subEl.style.height = '';
      const sh = Math.ceil(subEl.offsetHeight / cell) * cell;
      subEl.style.height = `${sh}px`;
    }
    const snapBtn = btn => {
      if (!btn) return;
      btn.style.width = '';
      btn.style.height = '';
      const wCells = Math.ceil(btn.offsetWidth / cell);
      const evenW = (wCells % 2 === 0 ? wCells : wCells + 1) * cell;
      const h = Math.ceil(42 / cell) * cell;
      btn.style.width = `${evenW}px`;
      btn.style.height = `${h}px`;
    };
    snapBtn(browseBtn);
    snapBtn(sampleBtn);
  }

  const sr = stage.getBoundingClientRect();
  const ar = canvas.getBoundingClientRect();
  stage.style.backgroundPosition = `${ar.left - sr.left}px ${ar.top - sr.top}px`;
}

logoSource.addEventListener('load', paintLogoGrid);

function syncHeaderOffset() {
  const header = document.querySelector('header');
  if (!header) return;
  document.documentElement.style.setProperty('--header-live', header.offsetHeight + 'px');
}

window.addEventListener('resize', () => {
  document.querySelectorAll('[data-mobile-tab]').forEach(tab => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.mobileTab;
    document.querySelectorAll('[data-mobile-tab]').forEach(t => {
      const on = t === tab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.inspector-block[data-panel]').forEach(p => {
      p.classList.toggle('mobile-active', p.dataset.panel === target);
    });
  });
});

syncHeaderOffset();
  paintLogoGrid();
});
document.querySelectorAll('[data-mobile-tab]').forEach(tab => {
  tab.addEventListener('click', () => {
    const target = tab.dataset.mobileTab;
    document.querySelectorAll('[data-mobile-tab]').forEach(t => {
      const on = t === tab;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.inspector-block[data-panel]').forEach(p => {
      p.classList.toggle('mobile-active', p.dataset.panel === target);
    });
  });
});

syncHeaderOffset();
paintLogoGrid();
syncControlsFromState();
