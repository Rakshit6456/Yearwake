import { boundsOf, upperIndex } from "./geo";
import { localDay, monthOfDay, yearOfDay } from "./time";
import { Trace } from "./trace";
import type { Dataset, Journey, LngLat } from "./types";

export interface Cam { center: LngLat; zoom: number; bearing: number; pitch: number }
export interface Caption { at: number; until: number; title: string; sub: string }

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
const invY = (y: number) => ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;

function gaussian(src: Float64Array, sigma: number): Float64Array<ArrayBuffer> {
  const r = Math.ceil(sigma * 2.5), k: number[] = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) { const w = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(w); sum += w; }
  const out = new Float64Array(src.length);
  for (let i = 0; i < src.length; i++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += src[Math.max(0, Math.min(src.length - 1, i + d))] * k[d + r];
    out[i] = s / sum;
  }
  return out;
}

/**
 * Turns a year into a film. Screen time goes to new places and long trips while routine
 * commutes flicker past; the camera path is computed ahead of time so it can look forward.
 */
export class Director {
  static readonly STEP = 0.05; // seconds between camera samples
  readonly duration: number;
  readonly months: { month: number; year: number; at: number }[] = [];
  readonly captions: Caption[] = [];
  private tau: number[] = []; // film time knots
  private real: number[] = []; // matching real timestamps
  private cx: Float64Array; private cy: Float64Array; private cz: Float64Array;

  constructor(readonly trace: Trace, axis: { t0: number; t1: number }, d: Dataset, seconds: number, view: { w: number; h: number }, still = false) {
    this.still = still;
    // a stay that began last year must not start the film in last December
    const t0 = Math.max(trace.t0, axis.t0), t1 = Math.min(trace.t1, axis.t1);
    const js = trace.journeys;
    const seenCity = new Set<string>(), seenSpot = new Map<string, number>();
    const spot = (p: LngLat) => p[0].toFixed(2) + "," + p[1].toFixed(2);
    const weights: number[] = [], monthOf: number[] = [];
    const firsts: (string | null)[] = [];
    const longest = js.reduce<Journey | null>((b, j) => ((j.distance ?? 0) > (b?.distance ?? 0) ? j : b), null);
    const firstVisit = trace.visits.find((v) => d.places[v.placeKey].city);
    if (firstVisit) seenCity.add(d.places[firstVisit.placeKey].city!);
    // Only cities with an actual recorded stop are announced; passing through does not count.
    const stops = new Set(trace.visits.map((v) => d.places[v.placeKey].city));
    for (const j of js) {
      const k = spot(j.to), n = seenSpot.get(k) ?? 0;
      seenSpot.set(k, n + 1);
      const km = (j.distance ?? 0) / 1000;
      const isNew = !!j.toCity && stops.has(j.toCity) && !seenCity.has(j.toCity);
      if (isNew) seenCity.add(j.toCity!);
      firsts.push(isNew ? j.toCity : null);
      const reach = Math.log2(1 + km / 4);
      weights.push(0.05 + (n === 0 ? 0.35 : 0.35 / (1 + n * 2)) + reach * (n > 4 ? 0.12 : 0.7) + (isNew ? 2 : 0));
      const day = localDay(j.start, j.startOff);
      monthOf.push(yearOfDay(day) * 12 + monthOfDay(day));
    }
    // Half of each month's share is equal, half follows how much happened in it.
    const keys = [...new Set(monthOf)].sort((a, b) => a - b);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const intro = 2.5, outro = 2;
    // Guaranteed screen time: a pause on arrival in each new city, and room for long hauls to breathe.
    const room = seconds - intro - outro;
    const extra = js.map((j) => { const km = (j.distance ?? 0) / 1000; return km > 200 ? Math.min(5, Math.log2(km / 100)) : 0; });
    const wanted = firsts.filter(Boolean).length * 1.8 + extra.reduce((a, b) => a + b, 0);
    const fit = Math.min(1, (room * 0.5) / Math.max(1e-6, wanted)), hold = 1.8 * fit;
    const body = Math.max(1, room - wanted * fit);
    const mw = new Map<number, number>();
    monthOf.forEach((m, i) => mw.set(m, (mw.get(m) ?? 0) + weights[i]));

    let tau = intro;
    const knot = (x: number, t: number) => {
      const n = this.real.length;
      if (n && t < this.real[n - 1]) t = this.real[n - 1]; // overlapping records: never run backwards
      this.tau.push(x); this.real.push(t);
    };
    knot(0, t0);
    knot(intro, js.length ? Math.max(t0, js[0].start) : t1);
    let prev = -1;
    js.forEach((j, i) => {
      const m = monthOf[i], share = body * (0.5 / keys.length + (0.5 * mw.get(m)!) / total);
      const dt = (share * weights[i]) / mw.get(m)!;
      if (m !== prev) { this.months.push({ month: m % 12, year: Math.floor(m / 12), at: prev < 0 ? 0 : tau }); prev = m; }
      const move = dt * 0.8 + extra[i] * fit;
      knot(tau, j.start);
      if (j === longest && (j.distance ?? 0) > 50_000) this.captions.push({ at: tau, until: tau + Math.max(2.4, move * 0.6), title: `${Math.round(j.distance! / 1000).toLocaleString("en-US")} km`, sub: "Longest journey of the year" });
      tau += move;
      knot(tau, j.end);
      if (firsts[i]) {
        this.captions.push({ at: tau - 0.15, until: tau + hold + 0.2, title: firsts[i]!, sub: `First stop in ${Math.floor(m / 12)}` });
        tau += hold;
        knot(tau, j.end);
      }
      tau += dt * 0.2;
    });
    if (!this.months.length) { const day = localDay(t0, trace.visits[0]?.startOff ?? 0); this.months.push({ month: monthOfDay(day), year: yearOfDay(day), at: 0 }); }
    knot(tau, Math.max(t1, this.real.at(-1)!));
    this.duration = tau + outro;
    knot(this.duration, t1);
    // captions never overlap: a later one trims the earlier
    this.captions.sort((a, b) => a.at - b.at);
    for (let i = 0; i + 1 < this.captions.length; i++) this.captions[i].until = Math.min(this.captions[i].until, this.captions[i + 1].at);

    // Camera: frame everything that happens from 1.2 s ago to 1.8 s ahead, then smooth.
    const S = Director.STEP, n = Math.ceil(this.duration / S) + 1;
    const pts: LngLat[] = Array.from({ length: n }, (_, i) => trace.at(this.timeAt(i * S))?.at ?? [0, 0]);
    // carry longitudes across the antimeridian so the camera takes the short way round
    const lng = new Float64Array(n);
    for (let i = 0; i < n; i++) lng[i] = i ? pts[i][0] - 360 * Math.round((pts[i][0] - lng[i - 1]) / 360) : pts[i][0];
    const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
    const back = Math.round(1.2 / S), fwd = Math.round(1.8 / S);
    const w = Math.max(200, view.w * 0.62), h = Math.max(200, view.h * 0.5);
    for (let i = 0; i < n; i++) {
      const win: LngLat[] = [];
      for (let k = Math.max(0, i - back); k <= Math.min(n - 1, i + fwd); k++) win.push([lng[k], pts[k][1]]);
      const b = boundsOf(win)!;
      const y0 = mercY(b[1]), y1 = mercY(b[3]);
      x[i] = (b[0] + b[2]) / 2; y[i] = (y0 + y1) / 2;
      const spanX = Math.max(1e-6, (b[2] - b[0]) / 360), spanY = Math.max(1e-6, (y1 - y0) / (2 * Math.PI));
      z[i] = Math.max(1.6, Math.min(13.2, Math.min(Math.log2(w / 512 / spanX), Math.log2(h / 512 / spanY))));
    }
    const sig = 0.9 / S;
    this.cx = gaussian(x, sig); this.cy = gaussian(y, sig);
    // The smoothed centre can drift from the marker on long hauls, so cap the zoom to keep it in
    // frame. Taking the window minimum first means smoothing cannot push the zoom back over the cap.
    for (let i = 0; i < n; i++) {
      const dx = Math.max(1e-9, Math.abs(lng[i] - this.cx[i]) / 360), dy = Math.max(1e-9, Math.abs(mercY(pts[i][1]) - this.cy[i]) / (2 * Math.PI));
      z[i] = Math.max(1.2, Math.min(z[i], Math.log2((view.w * 0.36) / 512 / dx), Math.log2((view.h * 0.22) / 512 / dy)));
    }
    const low = new Float64Array(n), rad = Math.round(sig * 1.6);
    for (let i = 0; i < n; i++) {
      let m = Infinity;
      for (let k = Math.max(0, i - rad); k <= Math.min(n - 1, i + rad); k++) if (z[k] < m) m = z[k];
      low[i] = m;
    }
    this.cz = gaussian(low, sig);
  }
  private still: boolean;

  timeAt(x: number): number {
    const i = upperIndex(this.tau, x);
    if (i < 0) return this.real[0];
    if (i >= this.tau.length - 1) return this.real.at(-1)!;
    const s = this.tau[i + 1] - this.tau[i];
    return this.real[i] + (s > 0 ? ((x - this.tau[i]) / s) * (this.real[i + 1] - this.real[i]) : 0);
  }
  cam(x: number): Cam {
    const f = Math.max(0, Math.min(this.cx.length - 1.001, x / Director.STEP)), i = Math.floor(f), u = f - i;
    const mix = (a: Float64Array) => a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * u;
    const zoom = mix(this.cz);
    const ease = Math.min(1, x / 4);
    return {
      center: [mix(this.cx), invY(mix(this.cy))], zoom,
      bearing: this.still ? 0 : Math.sin(x / 14) * 14 * ease,
      pitch: this.still ? 0 : ease * Math.max(0, Math.min(48, (zoom - 4) * 8)),
    };
  }
  monthAt(x: number) {
    let r = 0;
    this.months.forEach((m, i) => { if (m.at <= x) r = i; });
    return r;
  }
  captionAt(x: number) { return this.captions.find((c) => x >= c.at && x < c.until) ?? null; }
}
