/**
 * Canvas renderer for the map's continuous weather fields.
 *
 * Station readings are spread over a 200×150 grid (in the map's 800×600 SVG units) with
 * inverse-distance weighting. The grid is coloured, upscaled with smoothing, clipped to
 * the country outline and overlaid with marching-squares contours, so temperature reads
 * as banded isotherm "waves" and rain/snow as radar-like cells. Changing hour morphs the
 * station values over ~0.5 s; rain streaks and snow flecks move unless motion is reduced.
 */
export type FieldLayer = 'temperature' | 'precipitation' | 'wind';
/** `wind` is speed in km/h, `dir` the meteorological direction the wind blows from, in degrees. */
export interface FieldSample { id: string; x: number; y: number; temp: number; rain: number; snow: number; wind?: number; dir?: number; }

export const MAP_W = 800, MAP_H = 600;
const GW = 200, GH = 150, CELL = MAP_W / GW;

/**
 * Temperature scale (°C), ordered by hue and lightness from violet (cold) to crimson (hot). Stops are densest
 * between −8 and 9 °C, where Lithuania spends most of the year, so every 1° step is visibly different
 * (ΔE ≥ 5); the hue turns from cyan to green at 0 °C, reinforced by the white freezing line.
 */
export const tempStops: [number, [number, number, number]][] = [
  [-25, [88, 60, 160]], [-15, [58, 82, 188]], [-8, [42, 120, 206]], [-3, [36, 160, 212]], [-0.5, [64, 190, 206]],
  [0.5, [78, 186, 140]], [4, [128, 196, 96]], [9, [198, 204, 76]], [14, [240, 178, 62]], [20, [236, 122, 58]],
  [27, [206, 64, 70]], [35, [150, 36, 96]],
];
export function tempColor(value: number): [number, number, number] {
  if (value <= tempStops[0][0]) return tempStops[0][1];
  for (let i = 1; i < tempStops.length; i++) {
    const [v1, c1] = tempStops[i];
    if (value <= v1) {
      const [v0, c0] = tempStops[i - 1];
      const t = (value - v0) / (v1 - v0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return tempStops[tempStops.length - 1][1];
}
/** Rain rate (mm/h), log-interpolated: light cyan → blue → violet → magenta. */
export const rainStops: [number, [number, number, number]][] = [
  [0.1, [128, 208, 240]], [0.5, [84, 170, 232]], [1, [56, 126, 218]], [2, [82, 86, 206]], [5, [140, 72, 196]], [10, [204, 70, 168]],
];
function rainColor(value: number): [number, number, number] {
  const lv = Math.log(Math.max(value, 0.1));
  for (let i = 1; i < rainStops.length; i++) {
    if (value <= rainStops[i][0]) {
      const [v0, c0] = rainStops[i - 1], [v1, c1] = rainStops[i];
      const t = (lv - Math.log(v0)) / (Math.log(v1) - Math.log(v0));
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return rainStops[rainStops.length - 1][1];
}
/** Lookup tables: per-cell colour maths runs ~30k times per frame. */
const TEMP_MIN = -35, TEMP_LUT_STEP = .05, tempLut = Array.from({length: Math.round(80 / TEMP_LUT_STEP) + 1}, (_, i) => tempColor(TEMP_MIN + i * TEMP_LUT_STEP));
const tempLookup = (v: number) => tempLut[Math.max(0, Math.min(tempLut.length - 1, Math.round((v - TEMP_MIN) / TEMP_LUT_STEP)))];
const rainLut = Array.from({length: 256}, (_, i) => rainColor(.1 * Math.pow(100, i / 255)));
const rainLookup = (v: number) => rainLut[Math.max(0, Math.min(255, Math.round(Math.log(Math.max(v, .1) / .1) / Math.log(100) * 255)))];
/** Wind speed (km/h): calm deep teal → breezy sea-green → strong amber → gale magenta. */
export const windStops: [number, [number, number, number]][] = [
  [0, [34, 74, 96]], [8, [38, 112, 134]], [16, [52, 152, 150]], [25, [126, 184, 104]], [35, [222, 190, 74]], [50, [232, 122, 64]], [70, [198, 58, 116]],
];
export function windColor(value: number): [number, number, number] {
  if (value <= 0) return windStops[0][1];
  for (let i = 1; i < windStops.length; i++) if (value <= windStops[i][0]) {
    const [v0, c0] = windStops[i - 1], [v1, c1] = windStops[i], t = (value - v0) / (v1 - v0);
    return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
  }
  return windStops[windStops.length - 1][1];
}
const windLut = Array.from({length: 181}, (_, i) => windColor(i * .5));
const windLookup = (v: number) => windLut[Math.max(0, Math.min(180, Math.round(v * 2)))];
/** Wind "toward" vector in map units (y grows southwards). */
const toUV = (speed: number, from: number) => { const to = (from + 180) * Math.PI / 180; return [Math.sin(to) * speed, -Math.cos(to) * speed]; };
const smooth = (edge0: number, edge1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0))); return t * t * (3 - 2 * t); };
/** Isotherm spacing that yields a handful of lines for the current spread. */
export function isothermStep(min: number, max: number) { const spread = max - min; return spread <= 5 ? 1 : spread <= 12 ? 2 : 5; }

/** Marching squares: appends line segments (in map units) for one threshold. */
function contour(field: Float32Array, level: number, out: number[]) {
  for (let j = 0; j < GH - 1; j++) for (let i = 0; i < GW - 1; i++) {
    const a = field[j * GW + i], b = field[j * GW + i + 1], c = field[(j + 1) * GW + i + 1], d = field[(j + 1) * GW + i];
    const code = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const x = (i + .5) * CELL, y = (j + .5) * CELL;
    const top = () => [x + CELL * (level - a) / (b - a), y];
    const right = () => [x + CELL, y + CELL * (level - b) / (c - b)];
    const bottom = () => [x + CELL * (level - d) / (c - d), y + CELL];
    const left = () => [x, y + CELL * (level - a) / (d - a)];
    const seg = (p: number[], q: number[]) => out.push(p[0], p[1], q[0], q[1]);
    switch (code) {
      case 1: case 14: seg(left(), bottom()); break;
      case 2: case 13: seg(bottom(), right()); break;
      case 3: case 12: seg(left(), right()); break;
      case 4: case 11: seg(top(), right()); break;
      case 6: case 9: seg(top(), bottom()); break;
      case 7: case 8: seg(left(), top()); break;
      case 5: seg(left(), top()); seg(bottom(), right()); break;
      case 10: seg(top(), right()); seg(left(), bottom()); break;
    }
  }
}
function tile(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!); return canvas;
}

export class FieldRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 0; private height = 0; private dpr = 1;
  private weights: Float32Array[] = []; private local: Float32Array[] = []; private weightKey = '';
  private weightCache = new Map<string, {weights: Float32Array[]; local: Float32Array[]}>();
  private u = new Float32Array(GW * GH); private v = new Float32Array(GW * GH); private speed = new Float32Array(GW * GH);
  private trail = document.createElement('canvas'); private windParticles: Float32Array; private lastWind = 0;
  private temp = new Float32Array(GW * GH); private rain = new Float32Array(GW * GH); private snow = new Float32Array(GW * GH);
  private grid = tile(1, () => {}); private base = document.createElement('canvas');
  /** Per-cell rain/snow particle density (0–1), already zero outside the country. */
  private rainDensity = new Float32Array(GW * GH); private snowDensity = new Float32Array(GW * GH);
  private inside = new Uint8Array(GW * GH); private countryPath = new Path2D(); private deferred = 0;
  private rainDrops: Float32Array; private snowFlakes: Float32Array;
  private shown: FieldSample[] = []; private from: FieldSample[] = []; private target: FieldSample[] = [];
  private tweenStart = 0; private tweenFrame = 0; private raf = 0; private segments: [number[], string, number, number[], string][] = []; private lastTexture = 0; private phase = 0;
  private layer: FieldLayer = 'temperature'; private wet = false;
  /** Draw value labels on contour lines. */
  labels = true;
  /** Formats wind contour labels (km/h in). */
  windFormat: (kmh: number) => string = v => Math.round(v) + ' km/h';
  visible = true; motion = true;
  /** Time spent building the last field frame, in ms. Exposed for performance checks. */
  lastBuildMs = 0;

  constructor(private canvas: HTMLCanvasElement, private outline: [number, number][]) {
    this.ctx = canvas.getContext('2d')!;
    this.grid.width = GW; this.grid.height = GH;
    const probe = tile(1, () => {}).getContext('2d')!, country = this.countryPath;
    outline.forEach(([x, y], i) => i ? country.lineTo(x, y) : country.moveTo(x, y)); country.closePath();
    for (let n = 0; n < GW * GH; n++) this.inside[n] = probe.isPointInPath(country, (n % GW + .5) * CELL, (Math.floor(n / GW) + .5) * CELL) ? 1 : 0;
    // Deterministic particle seeds: [x, y, speed factor] in map units.
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.rainDrops = Float32Array.from({length: 700 * 3}, (_, i) => i % 3 === 0 ? rand() * MAP_W : i % 3 === 1 ? rand() * MAP_H : .75 + rand() * .5);
    this.snowFlakes = Float32Array.from({length: 420 * 3}, (_, i) => i % 3 === 0 ? rand() * MAP_W : i % 3 === 1 ? rand() * MAP_H : .6 + rand() * .8);
    // Wind particles: [x, y, age, maxAge], respawned inside the country.
    this.windParticles = new Float32Array(900 * 4);
    for (let k = 0; k < this.windParticles.length; k += 4) this.respawn(k, rand() * 60);
  }
  private respawn(k: number, age = 0) {
    for (let tries = 0; tries < 20; tries++) {
      const x = Math.random() * MAP_W, y = Math.random() * MAP_H;
      if (this.inside[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]) { this.windParticles.set([x, y, age, 40 + Math.random() * 50], k); return; }
    }
  }
  resize(width: number, height: number, dpr: number) {
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    Object.assign(this, {width, height, dpr});
    for (const c of [this.canvas, this.base, this.trail]) { c.width = Math.round(width * dpr); c.height = Math.round(height * dpr); }
    this.build(); this.paint(performance.now());
  }
  set(samples: FieldSample[], layer: FieldLayer, animate: boolean) {
    const layerChanged = layer !== this.layer; this.layer = layer;
    const sameSet = this.shown.length === samples.length && this.shown.every((s, i) => s.id === samples[i].id);
    this.from = sameSet ? this.shown : samples;
    this.target = samples;
    this.tweenStart = animate && this.motion && !layerChanged && sameSet ? performance.now() : 0;
    if (layerChanged) this.trail.getContext('2d')!.clearRect(0, 0, this.trail.width, this.trail.height);
    this.tweenFrame = 0;
    if (!this.tweenStart) {
      this.shown = samples;
      // Rebuild just after the next paint, so the interaction that caused it (key, swipe, click) paints first.
      if (!this.deferred) this.deferred = requestAnimationFrame(() => setTimeout(() => { this.deferred = 0; this.build(); this.paint(performance.now()); this.schedule(); }, 0));
      return;
    }
    this.schedule();
  }
  setVisible(visible: boolean) { this.visible = visible; this.schedule(); }
  destroy() { cancelAnimationFrame(this.raf); cancelAnimationFrame(this.deferred); }

  private schedule() { if (!this.raf) this.raf = requestAnimationFrame(this.tick); }
  private tick = (now: number) => {
    this.raf = 0;
    let busy = false;
    if (this.tweenStart) {
      const t = Math.min(1, (now - this.tweenStart) / 520), e = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      // The first frame after input would redraw the old hour, so skip it and keep interactions responsive.
      if (e > .01) {
        this.shown = this.target.map((s, i) => {
          const f = this.from[i] ?? s, mix = (a: number, b: number) => a + (b - a) * e;
          let wind = s.wind, dir = s.dir;
          if (f.wind !== undefined && s.wind !== undefined && f.dir !== undefined && s.dir !== undefined) {
            const [fu, fv] = toUV(f.wind, f.dir), [tu, tv] = toUV(s.wind, s.dir), u = mix(fu, tu), v = mix(fv, tv);
            wind = mix(f.wind, s.wind); dir = (Math.atan2(u, -v) * 180 / Math.PI + 180 + 360) % 360;
          }
          return {...s, temp: mix(f.temp, s.temp), rain: mix(f.rain, s.rain), snow: mix(f.snow, s.snow), wind, dir};
        });
        // Contours are the costliest step; mid-morph they refresh every third frame, and always on the final one.
        this.build(t >= 1 || this.tweenFrame++ % 3 === 0);
      }
      if (t < 1) busy = true; else this.tweenStart = 0;
    }
    const animateTexture = this.motion && this.visible && ((this.layer === 'precipitation' && this.wet) || this.layer === 'wind');
    if (animateTexture && now - this.lastTexture > 33) { this.phase += (now - (this.lastTexture || now)) / 1000; this.lastTexture = now; }
    if (!animateTexture) this.lastTexture = 0;
    this.paint(now);
    if (busy || animateTexture) this.schedule();
  };
  private ensureWeights(samples: FieldSample[]) {
    const key = samples.map(s => s.id + ':' + s.x.toFixed(1) + ',' + s.y.toFixed(1)).join();
    if (key === this.weightKey) return;
    this.weightKey = key;
    const cached = this.weightCache.get(key);
    if (cached) { this.weights = cached.weights; this.local = cached.local; return; }
    this.weights = samples.map(() => new Float32Array(GW * GH));
    this.local = samples.map(() => new Float32Array(GW * GH));
    const sigma2 = 2 * 58 * 58;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      // A gentle, fixed domain warp (≈±15 map units, ~10 km) turns concentric rings into flowing, wave-like fronts.
      const x0 = (i + .5) * CELL, y0 = (j + .5) * CELL, idx = j * GW + i;
      const px = x0 + 10 * Math.sin(y0 / 47 + 1.3) + 5 * Math.sin((x0 + y0) / 31);
      const py = y0 + 10 * Math.sin(x0 / 53 + .4) + 5 * Math.cos((x0 - y0) / 37);
      let total = 0, kernel = 0;
      const raw = samples.map(s => { const w = 1 / Math.pow(Math.hypot(px - s.x, py - s.y) + 22, 2.4); total += w; return w; });
      const gauss = samples.map(s => { const d2 = (px - s.x) ** 2 + (py - s.y) ** 2; const k = Math.exp(-d2 / sigma2); kernel += k; return k; });
      raw.forEach((w, k) => { this.weights[k][idx] = w / total; });
      // Rain and snow use a decaying kernel: far from any wet location the value falls to zero instead of the national mean.
      gauss.forEach((w, k) => { this.local[k][idx] = w / Math.max(kernel, 1); });
    }
    this.weightCache.set(key, {weights: this.weights, local: this.local});
  }
  private clipCountry(ctx: CanvasRenderingContext2D) {
    ctx.beginPath(); this.outline.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip();
  }
  /** Recompute the grids and redraw the static (non-moving) field into `base`. */
  private build(contours = true) {
    const started = performance.now();
    const samples = this.shown;
    const g = this.base.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.base.width, this.base.height);
    if (!samples.length || !this.width) { this.wet = false; return; }
    this.ensureWeights(samples);
    this.temp.fill(0); this.rain.fill(0); this.snow.fill(0); this.speed.fill(0); this.u.fill(0); this.v.fill(0);
    // Only the active layer's fields are accumulated; this runs on every tween frame.
    const size = GW * GH, temperature = this.layer === 'temperature';
    for (let k = 0; k < samples.length; k++) {
      const s = samples[k];
      if (temperature) { const w = this.weights[k], v = s.temp; for (let n = 0; n < size; n++) this.temp[n] += v * w[n]; }
      else if (this.layer === 'wind') {
        const w = this.weights[k], sp = s.wind ?? 0, [su, sv] = toUV(sp, s.dir ?? 0);
        for (let n = 0; n < size; n++) { this.speed[n] += sp * w[n]; this.u[n] += su * w[n]; this.v[n] += sv * w[n]; }
      }
      else { const l = this.local[k], r = s.rain, sn = s.snow; for (let n = 0; n < size; n++) { this.rain[n] += r * l[n]; this.snow[n] += sn * l[n]; } }
    }

    const image = new ImageData(GW, GH);
    let min = Infinity, max = -Infinity, wet = false;
    if (this.layer === 'temperature') for (let n = 0; n < GW * GH; n++) { min = Math.min(min, this.temp[n]); max = Math.max(max, this.temp[n]); }
    const band = isothermStep(min, max);
    for (let n = 0; n < GW * GH; n++) {
      const o = n * 4;
      if (this.layer === 'temperature') {
        const v = this.temp[n];
        const [r, gg, b] = tempLookup(v);
        // Subtle ridge shading inside each 1° band gives the field its layered, wave-like relief.
        // Continuous sawtooth (steep 15 % back-slope) so terraces stay crisp without stair-stepping at grid resolution.
        const f = v / band - Math.floor(v / band), ramp = f < .85 ? f / .85 : (1 - f) / .15;
        const shade = 1.06 - .16 * ramp;
        image.data[o] = r * shade; image.data[o + 1] = gg * shade; image.data[o + 2] = b * shade; image.data[o + 3] = 236;
      } else if (this.layer === 'wind') {
        const [r, gg, b] = windLookup(this.speed[n]);
        image.data[o] = r; image.data[o + 1] = gg; image.data[o + 2] = b; image.data[o + 3] = 228;
      } else {
        const r = this.rain[n], s = this.snow[n];
        const ra = smooth(.04, .14, r) * (.55 + .4 * smooth(.1, 3, r)), sa = smooth(.04, .14, s) * (.22 + .4 * smooth(.1, 1.5, s));
        if (ra > 0 || sa > 0) wet = true;
        const [rr, rg, rb] = rainLookup(r);
        // Rain is composited over a pale snow wash, so blue rain cells stay vivid where precipitation is mixed;
        // the moving flecks and dashed edge identify snow without relying on colour.
        const alpha = ra + sa * (1 - ra);
        if (alpha > 0) {
          image.data[o] = (rr * ra + 238 * sa * (1 - ra)) / alpha; image.data[o + 1] = (rg * ra + 242 * sa * (1 - ra)) / alpha;
          image.data[o + 2] = (rb * ra + 255 * sa * (1 - ra)) / alpha; image.data[o + 3] = alpha * 255;
        }
        this.rainDensity[n] = this.inside[n] * smooth(.06, 1.2, r); this.snowDensity[n] = this.inside[n] * smooth(.06, .8, s);
      }
    }
    this.wet = wet;
    this.grid.getContext('2d')!.putImageData(image, 0, 0);

    const scale = this.width * this.dpr / MAP_W;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.save(); this.clipCountry(g);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low'; // bilinear is ideal for a 4× upscale
    g.drawImage(this.grid, 0, 0, MAP_W, MAP_H);
    const labels: [number, number, string][] = [];
    if (contours) this.segments = [];
    const lines = (field: Float32Array, level: number, style: string, width: number, dash: number[] = [], label = '') => {
      if (contours) { const segs: number[] = []; contour(field, level, segs); this.segments.push([segs, style, width, dash, label]); }
    };
    const stroke = ([segs, style, width, dash, label]: [number[], string, number, number[], string]) => {
      if (!segs.length) return;
      if (label && this.labels) { const spot = this.labelSpot(segs, g); if (spot) labels.push([spot[0], spot[1], label]); }
      g.beginPath(); for (let k = 0; k < segs.length; k += 4) { g.moveTo(segs[k], segs[k + 1]); g.lineTo(segs[k + 2], segs[k + 3]); }
      g.strokeStyle = style; g.lineWidth = width / scale * this.dpr; g.setLineDash(dash.map(d => d / scale * this.dpr)); g.stroke(); g.setLineDash([]);
    };
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (this.layer === 'temperature') {
      const step = isothermStep(min, max);
      for (let level = Math.ceil(min / step) * step; level <= max; level += step) if (level !== 0) lines(this.temp, level, 'rgba(14,34,46,.5)', 1.2, [], this.format(level));
      lines(this.temp, 0, 'rgba(240,252,255,.95)', 2.2, [], this.format(0));
    } else if (this.layer === 'wind') {
      for (const level of [20, 40, 60]) lines(this.speed, level, 'rgba(12,30,40,.42)', 1.1, [], this.windFormat(level));
      // Without motion, show direction as a static arrow grid instead of moving particles.
      if (!this.motion) {
        g.strokeStyle = 'rgba(240,250,250,.78)'; g.lineWidth = 1.3 * this.dpr / scale; g.lineCap = 'round';
        g.beginPath();
        for (let y = 30; y < MAP_H; y += 46) for (let x = 30 + (y / 46 % 2) * 23; x < MAP_W; x += 46) {
          const n = Math.floor(y / CELL) * GW + Math.floor(x / CELL);
          if (!this.inside[n]) continue;
          const sp = Math.hypot(this.u[n], this.v[n]) || 1, len = 7 + Math.min(this.speed[n], 50) * .32, dx = this.u[n] / sp * len, dy = this.v[n] / sp * len;
          g.moveTo(x - dx / 2, y - dy / 2); g.lineTo(x + dx / 2, y + dy / 2);
          const a = Math.atan2(dy, dx); g.moveTo(x + dx / 2, y + dy / 2); g.lineTo(x + dx / 2 - 5 * Math.cos(a - .5), y + dy / 2 - 5 * Math.sin(a - .5));
          g.moveTo(x + dx / 2, y + dy / 2); g.lineTo(x + dx / 2 - 5 * Math.cos(a + .5), y + dy / 2 - 5 * Math.sin(a + .5));
        }
        g.save(); this.clipCountry(g); g.stroke(); g.restore();
      }
    } else {
      lines(this.rain, .1, 'rgba(150,220,250,.7)', 1);
      lines(this.rain, 1, 'rgba(225,240,255,.55)', 1);
      lines(this.rain, 5, 'rgba(255,230,250,.7)', 1);
      lines(this.snow, .1, 'rgba(240,244,255,.85)', 1.1, [3, 3]);
    }
    this.segments.forEach(stroke);
    g.restore();
    // Isotherm labels: small pills with the value, placed on each line away from city markers.
    g.font = '650 ' + (10.5 * this.dpr / scale) + 'px Manrope, Inter, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [x, y, text] of labels) {
      const w = g.measureText(text).width + 8 * this.dpr / scale, h = 15 * this.dpr / scale;
      g.fillStyle = 'rgba(16,38,50,.78)'; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill();
      g.fillStyle = '#eef8f8'; g.fillText(text, x, y + .5 * this.dpr / scale);
    }
    this.lastBuildMs = performance.now() - started;
  }
  /** Advects particles through the interpolated wind field and draws fading trails (Earth Nullschool style). */
  private paintWind(now: number) {
    const dt = this.lastWind ? Math.min(.05, (now - this.lastWind) / 1000) : 0; this.lastWind = now;
    const t = this.trail.getContext('2d')!, scale = this.width * this.dpr / MAP_W;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'destination-out'; t.fillStyle = 'rgba(0,0,0,.075)'; t.fillRect(0, 0, this.trail.width, this.trail.height);
    t.globalCompositeOperation = 'source-over';
    t.setTransform(scale, 0, 0, scale, 0, 0); t.strokeStyle = 'rgba(244,252,252,.82)'; t.lineWidth = 1.1 * this.dpr / scale; t.lineCap = 'round';
    t.beginPath();
    const p = this.windParticles, k0 = 2.2; // map units per second per km/h
    for (let k = 0; k < p.length; k += 4) {
      const n = Math.min(GH - 1, Math.max(0, Math.floor(p[k + 1] / CELL))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(p[k] / CELL)));
      if (!this.inside[n] || p[k + 2] > p[k + 3]) { this.respawn(k); continue; }
      const nx = p[k] + this.u[n] * k0 * dt, ny = p[k + 1] + this.v[n] * k0 * dt;
      if (dt > 0) { t.moveTo(p[k], p[k + 1]); t.lineTo(nx, ny); }
      p[k] = nx; p[k + 1] = ny; p[k + 2] += dt * 30;
    }
    t.stroke();
    this.ctx.drawImage(this.trail, 0, 0);
  }
  /** Unit-aware isotherm label; set from the component so °F users see °F. */
  format: (celsius: number) => string = c => Math.round(c) + '°';
  /** Exclusion points (city markers + labels) that isotherm labels avoid, in map units. */
  avoid: [number, number][] = [];
  private labelSpot(segs: number[], g: CanvasRenderingContext2D): [number, number] | null {
    const mids: [number, number][] = [];
    for (let k = 0; k < segs.length; k += 4) mids.push([(segs[k] + segs[k + 2]) / 2, (segs[k + 1] + segs[k + 3]) / 2]);
    const cx = mids.reduce((a, m) => a + m[0], 0) / mids.length, cy = mids.reduce((a, m) => a + m[1], 0) / mids.length;
    mids.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    for (let k = 0; k < mids.length; k += 3) {
      const [x, y] = mids[k];
      // Keep clear of each city's dot and the label that sits to its right and below.
      // City labels are fixed-size in CSS pixels, so convert the keep-out box to map units at the current size.
      const u = MAP_W / this.width;
      const clear = this.avoid.every(([ax, ay]) => !(x > ax - 24 * u && x < ax + 104 * u && y > ay - 16 * u && y < ay + 42 * u));
      // Inside test via the precomputed grid mask, pulled 2 cells in from the border.
      const n = Math.floor(y / CELL) * GW + Math.floor(x / CELL);
      if (clear && this.inside[n] && this.inside[n - 2] && this.inside[n + 2] && this.inside[n - 2 * GW] && this.inside[n + 2 * GW]) return [x, y];
    }
    return null;
  }
  private paint(now: number) {
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!this.width) return;
    ctx.drawImage(this.base, 0, 0);
    if (this.layer === 'wind') { if (this.motion) this.paintWind(now); return; }
    if (this.layer !== 'precipitation' || !this.wet) return;
    const scale = this.width * this.dpr / MAP_W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.lineCap = 'round';
    // Rain streaks fall steeply and fast; snow flecks drift slowly — motion and shape, not only colour, separate them.
    // Particles are binned into four opacity buckets so each frame is a handful of path draws.
    const draw = (seeds: Float32Array, density: Float32Array, fall: number, drift: number, rain: boolean) => {
      const buckets = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      for (let k = 0; k < seeds.length; k += 3) {
        const speed = seeds[k + 2];
        const sway = rain ? 0 : Math.sin(this.phase * 1.3 + seeds[k] * .05) * 4;
        const x = ((seeds[k] + drift * this.phase * speed + sway) % MAP_W + MAP_W) % MAP_W;
        const y = (seeds[k + 1] + fall * this.phase * speed) % MAP_H;
        const d = density[Math.min(GH - 1, Math.floor(y / CELL)) * GW + Math.min(GW - 1, Math.floor(x / CELL))];
        if (d < .08) continue;
        const path = buckets[Math.min(3, Math.floor(d * 4))];
        if (rain) { path.moveTo(x, y); path.lineTo(x - 2.2, y + 9); }
        else { path.moveTo(x + 1.5, y); path.arc(x, y, 1.5, 0, Math.PI * 2); }
      }
      buckets.forEach((path, i) => {
        ctx.globalAlpha = (rain ? .2 : .3) + i * (rain ? .14 : .17);
        if (rain) { ctx.strokeStyle = '#e4f4ff'; ctx.lineWidth = 1.1; ctx.stroke(path); } else { ctx.fillStyle = '#ffffff'; ctx.fill(path); }
      });
      ctx.globalAlpha = 1;
    };
    draw(this.rainDrops, this.rainDensity, 110, -26, true);
    draw(this.snowFlakes, this.snowDensity, 16, -5, false);
    void now;
  }
}
