import { haversine } from "./geo";
import type { LngLat } from "./types";

export interface CityTable { n: string[]; c: string[]; x: number[]; y: number[]; p: number[]; a: string[] }
export interface CityHit { city: string; country: string }

/**
 * Offline nearest-city lookup in two steps:
 * 1. nearest settlement, with only a mild pull towards larger ones;
 * 2. a small locality is reported as its metropolis, but only inside the same state or
 *    province. So Manhattan reads as New York City, while Jersey City stays itself.
 */
export class Geocoder {
  private grid = new Map<number, number[]>();
  private cache = new Map<string, CityHit | null>();
  constructor(private t: CityTable) {
    for (let i = 0; i < t.n.length; i++) {
      const k = this.key(Math.floor(t.x[i] / 1e4), Math.floor(t.y[i] / 1e4));
      const cell = this.grid.get(k);
      if (cell) cell.push(i);
      else this.grid.set(k, [i]);
    }
  }
  private key(x: number, y: number) {
    return (((x % 360) + 360) % 360) * 200 + y + 90;
  }
  lookup(at: LngLat): CityHit | null {
    const ck = at[0].toFixed(3) + "," + at[1].toFixed(3);
    const hit = this.cache.get(ck);
    if (hit !== undefined) return hit;
    const { t } = this;
    const cx = Math.floor(at[0]), cy = Math.floor(at[1]);
    const span = Math.min(8, Math.ceil(1 / Math.max(0.12, Math.cos((at[1] * Math.PI) / 180))));
    let best = -1, bestScore = Infinity;
    const near: [number, number][] = [];
    for (let dx = -span; dx <= span; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const i of this.grid.get(this.key(cx + dx, cy + dy)) ?? []) {
          const km = haversine(at, [t.x[i] / 1e4, t.y[i] / 1e4]) / 1000;
          if (km > 50) continue; // too far to honestly call it "in" that city
          if (t.p[i] >= 1.5e5) near.push([i, km]);
          const score = km / (1 + 0.003 * Math.sqrt(Math.min(t.p[i], 1e6)));
          if (score < bestScore) (bestScore = score), (best = i);
        }
    for (const [i, km] of near)
      if (best >= 0 && t.a[i] === t.a[best] && t.c[i] === t.c[best] && t.p[i] > t.p[best] * 3.5 && km < 0.01 * Math.sqrt(t.p[i])) best = i;
    const res = best < 0 ? null : { city: t.n[best], country: t.c[best] };
    this.cache.set(ck, res);
    return res;
  }
}
