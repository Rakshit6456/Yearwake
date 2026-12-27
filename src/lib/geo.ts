import type { LngLat } from "./types";

const R = 6371008.8;
const rad = Math.PI / 180;

export function haversine(a: LngLat, b: LngLat): number {
  const s =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function pathLength(p: LngLat[]): number {
  let d = 0;
  for (let i = 1; i < p.length; i++) d += haversine(p[i - 1], p[i]);
  return d;
}

export function validLngLat(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 &&
    !(lng === 0 && lat === 0)
  );
}

export type Bounds = [number, number, number, number]; // w s e n

export function boundsOf(points: Iterable<LngLat>): Bounds | null {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return w === Infinity ? null : [w, s, e, n];
}

/** Last index i with arr[i] <= v, or -1. */
export function upperIndex(arr: ArrayLike<number>, v: number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (arr[m] <= v) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}
