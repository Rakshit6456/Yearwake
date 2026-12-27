import tzlookup from "tz-lookup";
import type { LngLat } from "./types";

export const DAY = 86_400_000;
const MIN = 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();
const offsetCache = new Map<string, number>();

/** UTC offset (minutes) in force at a coordinate at a given instant, DST included. */
export function offsetAt(at: LngLat, t: number): number {
  let zone: string;
  try {
    zone = tzlookup(at[1], at[0]);
  } catch {
    return 0;
  }
  const key = zone + Math.floor(t / 900_000);
  const hit = offsetCache.get(key);
  if (hit !== undefined) return hit;
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
      hour: "numeric", minute: "numeric", second: "numeric",
    });
    formatters.set(zone, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(t)) p[x.type] = Number(x.value);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const off = Math.round((local - Math.floor(t / 1000) * 1000) / MIN);
  offsetCache.set(key, off);
  return off;
}

/** Local calendar day as an integer (days since 1970-01-01 on the local wall clock). */
export const localDay = (t: number, off: number) => Math.floor((t + off * MIN) / DAY);

export const dayFromYMD = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m, d) / DAY);
export const yearOfDay = (day: number) => new Date(day * DAY).getUTCFullYear();
export const monthOfDay = (day: number) => new Date(day * DAY).getUTCMonth();
export const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
export function parseIsoDay(s: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
  if (!m) return null;
  const day = dayFromYMD(+m[1], +m[2] - 1, +m[3]);
  return isoDay(day) === s ? day : null;
}

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(opts: Intl.DateTimeFormatOptions) {
  const k = JSON.stringify(opts);
  let f = cache.get(k);
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" })));
  return f;
}
export const fmtDay = (day: number, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) =>
  fmt(opts).format(day * DAY);
export const fmtTime = (t: number, off: number) =>
  fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t + off * MIN);

export function fmtOffset(off: number) {
  const a = Math.abs(off);
  const m = a % 60;
  return `UTC${off < 0 ? "−" : "+"}${Math.floor(a / 60)}${m ? ":" + String(m).padStart(2, "0") : ""}`;
}

export function fmtDuration(ms: number): string {
  const m = Math.round(ms / MIN);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

export function fmtKm(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString("en-US")} km`;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
