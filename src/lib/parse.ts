import { haversine, pathLength, upperIndex, validLngLat } from "./geo";
import type { Geocoder } from "./geocode";
import { MODES, toMode } from "./modes";
import { offsetAt } from "./time";
import type { Dataset, ExportFormat, Journey, LngLat, Place, Visit } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = Record<string, any>;
interface Pt { t: number; at: LngLat }

export class TimelineError extends Error {}

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Accepts "28.6°, 77.2°", "geo:28.6,77.2", {latLng}, {latitudeE7,longitudeE7}, {latE7,lngE7}. */
export function parseCoord(v: unknown): LngLat | null {
  if (typeof v === "string") {
    const m = v.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi);
    if (!m || m.length < 2) return null;
    const lat = +m[0], lng = +m[1];
    return validLngLat(lng, lat) ? [lng, lat] : null;
  }
  if (!isObj(v)) return null;
  if (v.latLng ?? v.LatLng) return parseCoord(v.latLng ?? v.LatLng);
  const la = v.latitudeE7 ?? v.latE7, lo = v.longitudeE7 ?? v.lngE7;
  if (typeof la === "number" && typeof lo === "number") {
    // Some old exports overflow a signed 32-bit integer.
    const fix = (n: number, lim: number) => (n > lim ? n - 2 ** 32 : n) / 1e7;
    const lat = fix(la, 9e8), lng = fix(lo, 18e8);
    return validLngLat(lng, lat) ? [lng, lat] : null;
  }
  const lat = v.latitude ?? v.lat, lng = v.longitude ?? v.lng;
  return typeof lat === "number" && typeof lng === "number" && validLngLat(lng, lat) ? [lng, lat] : null;
}

export function parseTime(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== "string" || !v) return null;
  if (/^\d{10,}$/.test(v)) return +v; // legacy "timestampMs"
  const t = Date.parse(v);
  return Number.isFinite(t) && t > 0 ? t : null;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? +v : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Local offset: explicit field first, then the place's own timezone rules. */
const offsetFor = (explicit: unknown, at: LngLat, t: number) => num(explicit) ?? offsetAt(at, t);

export function detectFormat(j: unknown): ExportFormat | null {
  if (Array.isArray(j))
    return j.some((s) => isObj(s) && s.startTime && (s.visit || s.activity || s.timelinePath)) ? "ios" : null;
  if (!isObj(j)) return null;
  if (Array.isArray(j.semanticSegments)) return "android";
  if (Array.isArray(j.timelineObjects)) return "takeout";
  if (Array.isArray(j.locations)) return "records";
  return null;
}

export class Collector {
  visits: Visit[] = [];
  journeys: Journey[] = [];
  places: Record<string, Place> = {};
  skipped = 0;
  duplicates = 0;
  private seen = new Set<string>();
  private loose: Pt[] = []; // path points in files that carry no visits or activities
  constructor(private geocoder: Geocoder | null) {}

  add(json: unknown): ExportFormat {
    const format = detectFormat(json);
    if (!format)
      throw new TimelineError(
        "This is valid JSON, but not a Google Timeline export. Expected semanticSegments, timelineObjects, locations, or the iPhone export's list of segments.",
      );
    const j = json as any;
    if (format === "android") this.segments(j.semanticSegments, j.userLocationProfile);
    else if (format === "ios") this.segments(j, null);
    else if (format === "takeout") this.takeout(j.timelineObjects);
    else this.records(j.locations);
    return format;
  }

  // ── On-device exports (Android and iPhone) ────────────────────────────────
  private segments(segs: unknown[], profile: unknown) {
    const labels = new Map<string, string>();
    if (isObj(profile) && Array.isArray(profile.frequentPlaces))
      for (const p of profile.frequentPlaces) if (isObj(p) && str(p.placeId) && str(p.label)) labels.set(p.placeId, p.label);

    const pts: Pt[] = [];
    const acts: { s: Obj; a: number; b: number }[] = [];
    let visits = 0;
    for (const s of segs) {
      if (!isObj(s)) { this.skipped++; continue; }
      const a = parseTime(s.startTime), b = parseTime(s.endTime);
      if (Array.isArray(s.timelinePath)) {
        for (const p of s.timelinePath) {
          const at = parseCoord(p?.point);
          const rel = num(p?.durationMinutesOffsetFromStartTime);
          const t = parseTime(p?.time) ?? (a !== null && rel !== null ? a + rel * 60_000 : null);
          if (at && t !== null) pts.push({ t, at });
          else this.skipped++;
        }
        continue;
      }
      if (!s.visit && !s.activity) continue; // timelineMemory etc.: summaries, not movements
      if (a === null || b === null || b < a) { this.skipped++; continue; }
      if (s.activity) { acts.push({ s, a, b }); continue; }
      const c = isObj(s.visit.topCandidate) ? s.visit.topCandidate : {};
      const at = parseCoord(c.placeLocation);
      if (!at) { this.skipped++; continue; }
      const id = str(c.placeId ?? c.placeID);
      visits++;
      this.visit({
        a, b, at, placeId: id, name: str(c.name), address: null,
        semantic: str(c.semanticType) ?? (id ? labels.get(id) ?? null : null),
        level: num(s.visit.hierarchyLevel) ?? 0, derived: false,
        offA: s.startTimeTimezoneUtcOffsetMinutes, offB: s.endTimeTimezoneUtcOffsetMinutes,
      });
    }
    pts.sort((x, y) => x.t - y.t);
    const times = pts.map((p) => p.t);
    for (const { s, a, b } of acts) {
      const from = parseCoord(s.activity.start), to = parseCoord(s.activity.end);
      if (!from || !to) { this.skipped++; continue; }
      const inside: Pt[] = [];
      for (let i = upperIndex(times, a) + 1; i < pts.length && times[i] < b; i++) inside.push(pts[i]);
      this.journey({
        a, b, from, to, inside, type: str(s.activity.topCandidate?.type), meters: num(s.activity.distanceMeters),
        derived: false, offA: s.startTimeTimezoneUtcOffsetMinutes, offB: s.endTimeTimezoneUtcOffsetMinutes,
      });
    }
    if (!visits && !acts.length) this.loose.push(...pts);
  }

  // ── Legacy Takeout "Semantic Location History" ────────────────────────────
  private takeout(objs: unknown[]) {
    for (const o of objs) {
      const v = isObj(o) ? o.placeVisit : null, m = isObj(o) ? o.activitySegment : null;
      const src = v ?? m;
      if (!isObj(src)) { this.skipped++; continue; }
      const d = isObj(src.duration) ? src.duration : {};
      const a = parseTime(d.startTimestamp ?? d.startTimestampMs), b = parseTime(d.endTimestamp ?? d.endTimestampMs);
      if (a === null || b === null || b < a) { this.skipped++; continue; }
      if (v) {
        const at = parseCoord(v.location) ?? parseCoord({ latE7: v.centerLatE7, lngE7: v.centerLngE7 });
        if (!at) { this.skipped++; continue; }
        const loc = isObj(v.location) ? v.location : {};
        this.visit({
          a, b, at, placeId: str(loc.placeId), name: str(loc.name), address: str(loc.address),
          semantic: str(loc.semanticType)?.replace(/^TYPE_/, "") ?? null, level: 0, derived: false,
        });
        for (const c of Array.isArray(v.childVisits) ? v.childVisits : []) {
          const ca = parseTime(c?.duration?.startTimestamp ?? c?.duration?.startTimestampMs);
          const cb = parseTime(c?.duration?.endTimestamp ?? c?.duration?.endTimestampMs);
          const cat = parseCoord(c?.location);
          if (ca !== null && cb !== null && cb >= ca && cat)
            this.visit({
              a: ca, b: cb, at: cat, placeId: str(c.location.placeId), name: str(c.location.name),
              address: str(c.location.address), semantic: null, level: 1, derived: false,
            });
        }
      } else {
        const raw = Array.isArray(m.simplifiedRawPath?.points) ? m.simplifiedRawPath.points : [];
        const way = [m.waypointPath?.waypoints, m.transitPath?.transitStops].find((x) => Array.isArray(x) && x.length) ?? [];
        const inside: Pt[] = [];
        for (const p of raw) {
          const at = parseCoord(p), t = parseTime(p?.timestamp ?? p?.timestampMs);
          if (at && t !== null && t > a && t < b) inside.push({ t, at });
        }
        inside.sort((x, y) => x.t - y.t);
        const untimed = way.map(parseCoord).filter((x: LngLat | null): x is LngLat => !!x);
        const from = parseCoord(m.startLocation) ?? untimed[0] ?? inside[0]?.at;
        const to = parseCoord(m.endLocation) ?? untimed.at(-1) ?? inside.at(-1)?.at;
        if (!from || !to) { this.skipped++; continue; }
        this.journey({
          a, b, from, to, inside, untimed: untimed.length > inside.length ? untimed : undefined,
          type: str(m.activityType), meters: num(m.distance ?? m.distanceMeters), derived: false,
        });
      }
    }
  }

  // ── Raw GPS log ───────────────────────────────────────────────────────────
  private records(locs: unknown[]) {
    for (const l of locs) {
      const at = parseCoord(l), t = isObj(l) ? parseTime(l.timestamp ?? l.timestampMs) : null;
      if (!at || t === null) { this.skipped++; continue; }
      const acc = num((l as Obj).accuracy);
      if (acc !== null && acc > 200) continue; // cell-tower guesses
      this.loose.push({ t, at });
    }
  }

  private visit(v: {
    a: number; b: number; at: LngLat; placeId: string | null; name: string | null; address: string | null;
    semantic: string | null; level: number; derived: boolean; offA?: unknown; offB?: unknown;
  }) {
    const id = `v${v.a}-${v.b}-${v.at[1].toFixed(4)},${v.at[0].toFixed(4)}-${v.level}`;
    if (this.seen.has(id)) { this.duplicates++; return; }
    this.seen.add(id);
    const key = v.placeId ?? `${v.at[1].toFixed(3)},${v.at[0].toFixed(3)}`;
    const sem = v.semantic && v.semantic !== "UNKNOWN" ? v.semantic.toUpperCase().replace(/\s+/g, "_") : null;
    const p = this.places[key];
    if (!p) {
      const g = this.geocoder?.lookup(v.at);
      this.places[key] = {
        key, at: v.at, placeId: v.placeId, name: v.name, address: v.address, semantic: sem,
        city: g?.city ?? null, country: g?.country ?? null,
      };
    } else {
      p.name ??= v.name;
      p.address ??= v.address;
      if (sem && (!p.semantic || p.semantic.startsWith("INFERRED"))) p.semantic = sem;
    }
    this.visits.push({
      id, kind: "visit", start: v.a, end: v.b, startOff: offsetFor(v.offA, v.at, v.a), endOff: offsetFor(v.offB, v.at, v.b),
      at: v.at, placeKey: key, semantic: sem, level: v.level, derived: v.derived,
    });
  }

  private journey(j: {
    a: number; b: number; from: LngLat; to: LngLat; inside: Pt[]; untimed?: LngLat[];
    type: string | null; meters: number | null; derived: boolean; offA?: unknown; offB?: unknown;
  }) {
    const id = `j${j.a}-${j.b}-${j.from[1].toFixed(4)},${j.from[0].toFixed(4)}`;
    if (this.seen.has(id)) { this.duplicates++; return; }
    this.seen.add(id);
    let path: LngLat[], times: number[];
    if (j.untimed) {
      path = [j.from, ...j.untimed, j.to];
      const total = pathLength(path) || 1;
      let d = 0;
      times = path.map((p, i) => { if (i) d += haversine(path[i - 1], p); return j.a + ((j.b - j.a) * d) / total; });
    } else {
      path = [j.from, ...j.inside.map((p) => p.at), j.to];
      times = [j.a, ...j.inside.map((p) => p.t), j.b];
    }
    // Keep lines continuous across the antimeridian instead of wrapping round the globe.
    for (let i = 1; i < path.length; i++) {
      const d = path[i][0] - path[i - 1][0];
      if (Math.abs(d) > 180) path[i] = [path[i][0] - 360 * Math.round(d / 360), path[i][1]];
    }
    const hasPath = path.length > 2;
    const mode = toMode(j.type);
    const hours = (j.b - j.a) / 3_600_000;
    // A hop that would need an impossible speed is a recording glitch: keep the points, drop the line.
    const breaks: number[] = [];
    let trace = 0; // metres actually supported by the GPS trace
    for (let i = 1; i < path.length; i++) {
      const m = haversine(path[i - 1], path[i]), h = Math.max(60_000, times[i] - times[i - 1]) / 3_600_000;
      if (hasPath && m > 3000 && m / 1000 / h > Math.max(200, MODES[mode].max * 1.5)) breaks.push(i);
      else trace += m;
    }
    let distance = j.meters !== null && j.meters >= 0 ? j.meters : null;
    let source: Journey["distanceSource"] = distance === null ? null : "recorded";
    let issue: Journey["distanceIssue"] = null;
    // Without a recorded figure, only measure when there is an actual GPS trace.
    if (distance === null && hasPath) (distance = trace), (source = "path");
    if (distance === null) issue = "no-data";
    else if (distance > 500 && (hours <= 0 || distance / 1000 / hours > MODES[mode].max))
      (distance = null), (source = null), (issue = "implausible-speed");
    else if (hasPath && trace > distance * 1.5 + 5000) (distance = null), (source = null), (issue = "conflict");
    // If the stated start or end is on the far side of a glitch, trust the trace for the city.
    const a = breaks[0] === 1 ? path[1] : j.from, z = breaks.at(-1) === path.length - 1 ? path.at(-2)! : j.to;
    this.journeys.push({
      id, kind: "journey", start: j.a, end: j.b, startOff: offsetFor(j.offA, j.from, j.a), endOff: offsetFor(j.offB, j.to, j.b),
      mode, rawType: j.type, from: j.from, to: j.to, path, times, breaks, distance, distanceSource: source, distanceIssue: issue, hasPath,
      fromCity: this.geocoder?.lookup(a)?.city ?? null, toCity: this.geocoder?.lookup(z)?.city ?? null, derived: j.derived,
    });
  }

  /** Raw logs have no visits. A stop is 15+ minutes within 150 m; everything between is a journey. */
  private derive() {
    const p = this.loose.sort((a, b) => a.t - b.t);
    let leg: Pt[] = [];
    const flush = () => {
      if (leg.length > 1 && haversine(leg[0].at, leg.at(-1)!.at) + pathLength(leg.map((x) => x.at)) > 300)
        this.journey({
          a: leg[0].t, b: leg.at(-1)!.t, from: leg[0].at, to: leg.at(-1)!.at, inside: leg.slice(1, -1),
          type: null, meters: null, derived: true,
        });
      leg = [];
    };
    for (let i = 0; i < p.length; ) {
      let k = i + 1;
      while (k < p.length && haversine(p[i].at, p[k].at) < 150) k++;
      const last = p[k - 1];
      if (k - i > 1 && last.t - p[i].t >= 900_000) {
        leg.push(p[i]);
        flush();
        this.visit({ a: p[i].t, b: last.t, at: p[i].at, placeId: null, name: null, address: null, semantic: null, level: 0, derived: true });
        leg = [last];
        i = k;
      } else {
        // a silent gap of 2h+ is missing data, not a journey
        if (leg.length && p[i].t - leg.at(-1)!.t > 7_200_000) flush();
        leg.push(p[i]);
        i++;
      }
    }
    flush();
    this.loose = [];
  }

  finish(fileNames: string[], formats: ExportFormat[], isSample: boolean): Dataset {
    if (this.loose.length && !this.visits.length && !this.journeys.length) this.derive();
    if (!this.visits.length && !this.journeys.length)
      throw new TimelineError("The file was read, but it contains no usable visits or journeys.");
    this.visits.sort((a, b) => a.start - b.start || a.level - b.level);
    this.journeys.sort((a, b) => a.start - b.start);
    return {
      version: 3, fileNames, formats, isSample, visits: this.visits, journeys: this.journeys, places: this.places,
      skipped: this.skipped, duplicates: this.duplicates,
    };
  }
}
