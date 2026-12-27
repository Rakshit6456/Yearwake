import { upperIndex } from "./geo";
import type { Journey, LngLat, Visit } from "./types";

export interface Moment {
  at: LngLat;
  off: number;
  journey: Journey | null;
  visit: Visit | null; // null together with journey = nothing recorded at this instant
}

/** Answers "where was I at time t?" for a chronological slice of the timeline. */
export class Trace {
  readonly starts: number[];
  private vStarts: number[];
  /** cumulative recorded metres before journey i */
  readonly metres: number[];
  readonly t0: number;
  readonly t1: number;
  constructor(readonly visits: Visit[], readonly journeys: Journey[]) {
    this.starts = journeys.map((j) => j.start);
    this.vStarts = visits.map((v) => v.start);
    let m = 0;
    this.metres = journeys.map((j) => { const x = m; m += j.distance ?? 0; return x; });
    this.metres.push(m);
    let a = Infinity, b = -Infinity;
    for (const e of [...visits, ...journeys]) { if (e.start < a) a = e.start; if (e.end > b) b = e.end; }
    this.t0 = a === Infinity ? 0 : a;
    this.t1 = b === -Infinity ? 0 : b;
  }
  get empty() { return !this.visits.length && !this.journeys.length; }

  static pointOn(j: Journey, t: number): LngLat {
    const i = upperIndex(j.times, t);
    if (i < 0) return j.from;
    if (i >= j.path.length - 1) return j.to;
    const span = j.times[i + 1] - j.times[i];
    const f = span > 0 ? (t - j.times[i]) / span : 1;
    if (j.breaks.includes(i + 1)) return j.path[i]; // hold, then jump
    const a = j.path[i], b = j.path[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }
  static partial(j: Journey, t: number): LngLat[] {
    const i = upperIndex(j.times, t);
    return i < 0 ? [] : [...j.path.slice(0, i + 1), Trace.pointOn(j, t)];
  }
  /** index of the last journey that has started by t */
  journeyIndex(t: number) { return upperIndex(this.starts, t); }
  metresAt(t: number) {
    const i = this.journeyIndex(t);
    if (i < 0) return 0;
    const j = this.journeys[i];
    const f = t >= j.end || j.end <= j.start ? 1 : (t - j.start) / (j.end - j.start);
    return this.metres[i] + (j.distance ?? 0) * f;
  }

  at(t: number): Moment | null {
    if (this.empty) return null;
    const ji = this.journeyIndex(t), j = ji >= 0 ? this.journeys[ji] : null;
    if (j && t < j.end) return { at: Trace.pointOn(j, t), off: j.startOff, journey: j, visit: null };
    const vi = upperIndex(this.vStarts, t);
    let last: Visit | null = null;
    for (let k = vi; k >= 0 && k > vi - 6; k--) {
      const v = this.visits[k];
      if (t <= v.end) return { at: v.at, off: v.endOff, journey: null, visit: v };
      if (!last || v.end > last.end) last = v;
    }
    if (j && (!last || j.end >= last.end)) return { at: j.to, off: j.endOff, journey: null, visit: null };
    if (last) return { at: last.at, off: last.endOff, journey: null, visit: null };
    const f = this.visits[0], g = this.journeys[0];
    return f && (!g || f.start <= g.start)
      ? { at: f.at, off: f.startOff, journey: null, visit: null }
      : { at: g.from, off: g.startOff, journey: null, visit: null };
  }
}
