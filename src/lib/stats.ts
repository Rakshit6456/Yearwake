import { localDay, monthOfDay, yearOfDay } from "./time";
import type { Dataset, Journey, Mode, Place, Visit } from "./types";

export interface Range { from: number; to: number } // inclusive local days

export const visitDays = (v: Visit | Journey): [number, number] => [localDay(v.start, v.startOff), localDay(v.end, v.endOff)];
const overlaps = (e: Visit | Journey, r: Range) => {
  const [a, b] = visitDays(e);
  return a <= r.to && b >= r.from;
};

export function datasetRange(d: Dataset): Range {
  let from = Infinity, to = -Infinity;
  for (const list of [d.visits, d.journeys] as (Visit | Journey)[][])
    for (const e of list) {
      const [a, b] = visitDays(e);
      if (a < from) from = a;
      if (b > to) to = b;
    }
  return { from, to };
}

export function yearsOf(d: Dataset): number[] {
  const r = datasetRange(d);
  const ys = new Set<number>();
  for (const e of [...d.visits, ...d.journeys]) ys.add(yearOfDay(localDay(e.start, e.startOff)));
  return [...ys].filter((y) => y >= yearOfDay(r.from)).sort((a, b) => b - a);
}

export function filterRange(d: Dataset, r: Range) {
  return {
    visits: d.visits.filter((v) => overlaps(v, r)),
    // a journey belongs to the day it started, so ranges never double-count distance
    journeys: d.journeys.filter((j) => { const a = localDay(j.start, j.startOff); return a >= r.from && a <= r.to; }),
  };
}

export interface PlaceStat { place: Place; visits: number; ms: number; first: Visit; last: Visit }
export interface Stats {
  places: PlaceStat[]; // by visits desc
  visits: number;
  journeys: number;
  distance: number | null;
  distanceExcluded: number;
  modes: { mode: Mode; count: number; distance: number; ms: number }[];
  months: { key: number; year: number; month: number; journeys: number; visits: number; distance: number }[];
  activeMonth: { year: number; month: number; journeys: number } | null;
  cities: { name: string; country: string; days: number; visits: number }[];
  countries: { code: string; visits: number }[];
  longest: Journey | null;
  daysRecorded: number;
}

export function computeStats(d: Dataset, visits: Visit[], journeys: Journey[], r: Range): Stats {
  const pm = new Map<string, PlaceStat>();
  const cm = new Map<string, { name: string; country: string; days: Set<number>; visits: number }>();
  const co = new Map<string, number>();
  const mm = new Map<number, Stats["months"][number]>();
  const days = new Set<number>();
  const month = (day: number) => {
    const y = yearOfDay(day), m = monthOfDay(day), k = y * 12 + m;
    let x = mm.get(k);
    if (!x) mm.set(k, (x = { key: k, year: y, month: m, journeys: 0, visits: 0, distance: 0 }));
    return x;
  };
  for (const v of visits) {
    const place = d.places[v.placeKey];
    const [a, b] = visitDays(v);
    const lo = Math.max(a, r.from), hi = Math.min(b, r.to);
    // only count the part of a long stay that falls inside the range
    const ms = Math.max(0, Math.min(v.end + v.endOff * 6e4, (r.to + 1) * 864e5) - Math.max(v.start + v.startOff * 6e4, r.from * 864e5));
    const s = pm.get(v.placeKey);
    if (s) (s.visits++, (s.ms += ms), (s.last = v));
    else pm.set(v.placeKey, { place, visits: 1, ms, first: v, last: v });
    for (let x = lo; x <= hi; x++) days.add(x);
    if (a >= r.from) month(a).visits++;
    if (place.city) {
      const k = place.city + "|" + place.country;
      let c = cm.get(k);
      if (!c) cm.set(k, (c = { name: place.city, country: place.country!, days: new Set(), visits: 0 }));
      c.visits++;
      for (let x = lo; x <= hi; x++) c.days.add(x);
      co.set(place.country!, (co.get(place.country!) ?? 0) + 1);
    }
  }
  const modes = new Map<Mode, Stats["modes"][number]>();
  let distance = 0, known = 0, longest: Journey | null = null;
  for (const j of journeys) {
    const day = localDay(j.start, j.startOff);
    days.add(day);
    const m = month(day);
    m.journeys++;
    let x = modes.get(j.mode);
    if (!x) modes.set(j.mode, (x = { mode: j.mode, count: 0, distance: 0, ms: 0 }));
    x.count++;
    x.ms += j.end - j.start;
    if (j.distance !== null) {
      known++;
      distance += j.distance;
      x.distance += j.distance;
      m.distance += j.distance;
      if (!longest || j.distance > longest.distance!) longest = j;
    }
  }
  const months = [...mm.values()].sort((a, b) => a.key - b.key);
  const top = months.reduce<Stats["months"][number] | null>((b, m) => (!b || m.journeys > b.journeys ? m : b), null);
  return {
    places: [...pm.values()].sort((a, b) => b.visits - a.visits || b.ms - a.ms),
    visits: visits.length, journeys: journeys.length,
    distance: known ? distance : null, distanceExcluded: journeys.length - known,
    modes: [...modes.values()].sort((a, b) => b.distance - a.distance || b.count - a.count),
    months, activeMonth: top && top.journeys ? top : null,
    cities: [...cm.values()].map((c) => ({ ...c, days: c.days.size })).sort((a, b) => b.days - a.days || b.visits - a.visits),
    countries: [...co].map(([code, n]) => ({ code, visits: n })).sort((a, b) => b.visits - a.visits),
    longest, daysRecorded: days.size,
  };
}

const SEMANTIC: Record<string, string> = {
  HOME: "Home", INFERRED_HOME: "Home (inferred by Google)", WORK: "Work", INFERRED_WORK: "Work (inferred by Google)",
};

/** Never invents a name: export name → your own label → Google's Home/Work tag → "Unnamed place". */
export function placeName(p: Place, names: Record<string, string>): string {
  return names[p.key] ?? p.name ?? (p.semantic && SEMANTIC[p.semantic]) ?? (p.city ? `Unnamed place, ${p.city}` : "Unnamed place");
}
export const hasName = (p: Place, names: Record<string, string>) =>
  !!(names[p.key] ?? p.name ?? (p.semantic && SEMANTIC[p.semantic]));

const regions = typeof Intl !== "undefined" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export function countryName(code: string) {
  try { return regions?.of(code) ?? code; } catch { return code; }
}
