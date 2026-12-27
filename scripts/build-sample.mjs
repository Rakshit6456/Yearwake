// Generates a FICTIONAL year in the real Android export format. Deterministic.
import fs from "node:fs";
let seed = 20260101;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const P = {
  home: ["HOME", 38.7139, -9.1394], work: ["WORK", 38.7369, -9.1427], cafe: [null, 38.7107, -9.1437], gym: [null, 38.7223, -9.1508],
  market: [null, 38.7069, -9.1459], park: [null, 38.7281, -9.1526], belem: [null, 38.6916, -9.216], friend: [null, 38.7495, -9.1604],
  cascais: [null, 38.6979, -9.4215], sintra: [null, 38.7876, -9.3904], porto: [null, 41.1466, -8.6109], ribeira: [null, 41.1405, -8.613],
  madrid: [null, 40.4155, -3.7074], prado: [null, 40.4138, -3.6921], tokyo: [null, 35.6595, 139.7005], asakusa: [null, 35.7148, 139.7967],
  kyoto: [null, 35.0036, 135.7788], arashi: [null, 35.017, 135.6713], lagos: [null, 37.1028, -8.673], faro: [null, 37.0194, -7.9304],
  lis: [null, 38.7742, -9.1342], nrt: [null, 35.78, 140.32], mad: [null, 40.4983, -3.5676], ny: [null, 40.758, -73.9855], jfk: [null, 40.6413, -73.7781],
  brooklyn: [null, 40.7061, -73.9969],
};
const off = (lng, t) => {
  const d = new Date(t), y = d.getUTCFullYear();
  const sun = (m, n) => { const x = new Date(Date.UTC(y, m, 1)); const f = (7 - x.getUTCDay()) % 7; return Date.UTC(y, m, 1 + f + 7 * n); };
  const last = (m) => { const x = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, x.getUTCDate() - x.getUTCDay()); };
  if (lng > 100) return 540;
  if (lng < -50) return t > sun(2, 1) && t < sun(10, 0) ? -240 : -300;
  const dst = t > last(2) && t < last(9) ? 60 : 0;
  return (lng > -7.4 ? 60 : 0) + dst;
};
const iso = (t, o) => new Date(t + o * 6e4).toISOString().replace("Z", (o < 0 ? "-" : "+") + String(Math.floor(Math.abs(o) / 60)).padStart(2, "0") + ":" + String(Math.abs(o) % 60).padStart(2, "0"));
const ll = (a, b) => `${a.toFixed(7)}°, ${b.toFixed(7)}°`;
const hav = (a, b) => { const r = Math.PI / 180, s = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[2] - a[2]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(s)); };
const segs = []; let here = "home", t = Date.UTC(2026, 0, 1, 0, 5), arrived = t;
const SPEED = { WALKING: 4.6, CYCLING: 15, IN_SUBWAY: 28, IN_PASSENGER_VEHICLE: 55, IN_TRAIN: 120, FLYING: 780, IN_BUS: 22, IN_FERRY: 25, MOTORCYCLING: 40 };
function go(to, type, at) {
  const A = P[here], B = P[to]; if (at) t = Math.max(at, t + 6e5);
  const oa = off(A[2], t);
  segs.push({ startTime: iso(arrived, off(A[2], arrived)), endTime: iso(t, oa), startTimeTimezoneUtcOffsetMinutes: off(A[2], arrived), endTimeTimezoneUtcOffsetMinutes: oa,
    visit: { hierarchyLevel: 0, probability: 0.9, topCandidate: { placeId: "SAMPLE_" + here, semanticType: A[0] ?? "UNKNOWN", probability: 0.9, placeLocation: { latLng: ll(A[1], A[2]) } } } });
  const km = hav(A, B) * (type === "FLYING" ? 1.01 : 1.25), dur = (km / SPEED[type]) * 36e5 + 2e5, end = t + dur, ob = off(B[2], end);
  segs.push({ startTime: iso(t, oa), endTime: iso(end, ob), startTimeTimezoneUtcOffsetMinutes: oa, endTimeTimezoneUtcOffsetMinutes: ob,
    activity: { start: { latLng: ll(A[1], A[2]) }, end: { latLng: ll(B[1], B[2]) }, distanceMeters: Math.round(km * 1000), topCandidate: { type, probability: 0.8 } } });
  const n = type === "FLYING" ? 40 : Math.min(40, 6 + Math.round(km / 3)), w1 = (rnd() - .5) * .16, w2 = (rnd() - .5) * .08, dy = B[1] - A[1], dx = B[2] - A[2];
  const path = [];
  for (let i = 1; i < n; i++) {
    const f = i / n, bend = type === "FLYING" ? Math.sin(f * Math.PI) * (Math.abs(dx) > 60 ? (dx > 0 ? .12 : -.08) : .05) : Math.sin(f * Math.PI) * w1 + Math.sin(f * 9) * w2 * Math.sin(f * Math.PI);
    path.push({ point: ll(A[1] + dy * f + dx * bend, A[2] + dx * f - dy * bend), time: iso(t + dur * f, oa) });
  }
  segs.push({ startTime: iso(t, oa), endTime: iso(end, oa), timelinePath: path });
  here = to; t = end; arrived = end;
}
const day = (m, d, h, mi = 0) => Date.UTC(2026, m - 1, d, h, mi) + (rnd() - .5) * 24e5;
const trips = {
  "2-13": () => { go("porto", "IN_TRAIN", day(2, 13, 17)); go("ribeira", "WALKING", day(2, 14, 11)); go("porto", "WALKING", day(2, 14, 18)); go("home", "IN_TRAIN", day(2, 15, 17)); return "2-15"; },
  "4-3": () => { go("lis", "IN_PASSENGER_VEHICLE", day(4, 3, 6)); go("nrt", "FLYING", day(4, 3, 9)); go("tokyo", "IN_TRAIN", t + 4e6); go("asakusa", "IN_SUBWAY", day(4, 5, 1)); go("tokyo", "IN_SUBWAY", day(4, 5, 8)); go("kyoto", "IN_TRAIN", day(4, 8, 1)); go("arashi", "IN_BUS", day(4, 9, 1)); go("kyoto", "IN_BUS", day(4, 9, 7)); go("tokyo", "IN_TRAIN", day(4, 13, 2)); go("nrt", "IN_TRAIN", day(4, 15, 0)); go("lis", "FLYING", day(4, 15, 3)); go("home", "IN_PASSENGER_VEHICLE", t + 3e6); return "4-15"; },
  "6-5": () => { go("madrid", "IN_PASSENGER_VEHICLE", day(6, 5, 8)); go("prado", "WALKING", day(6, 6, 10)); go("madrid", "WALKING", day(6, 6, 15)); go("home", "IN_PASSENGER_VEHICLE", day(6, 8, 9)); return "6-8"; },
  "8-1": () => { go("lagos", "IN_PASSENGER_VEHICLE", day(8, 1, 9)); go("faro", "IN_PASSENGER_VEHICLE", day(8, 7, 10)); go("lagos", "IN_PASSENGER_VEHICLE", day(8, 7, 19)); go("home", "IN_PASSENGER_VEHICLE", day(8, 14, 10)); return "8-14"; },
  "10-9": () => { go("lis", "IN_PASSENGER_VEHICLE", day(10, 9, 8)); go("jfk", "FLYING", day(10, 9, 11)); go("ny", "IN_SUBWAY", t + 4e6); go("brooklyn", "CYCLING", day(10, 11, 15)); go("ny", "WALKING", day(10, 11, 20)); go("jfk", "IN_PASSENGER_VEHICLE", day(10, 16, 20)); go("lis", "FLYING", day(10, 17, 0)); go("home", "IN_PASSENGER_VEHICLE", t + 3e6); return "10-17"; },
};
let until = 0;
for (let d = Date.UTC(2026, 0, 2); d <= Date.UTC(2026, 11, 20); d += 864e5) {
  if (d <= until) continue;
  const D = new Date(d), m = D.getUTCMonth() + 1, dd = D.getUTCDate(), w = D.getUTCDay(), key = `${m}-${dd}`;
  if (trips[key]) { const [a, b] = trips[key]().split("-"); until = Date.UTC(2026, a - 1, b); continue; }
  if (w >= 1 && w <= 5) {
    go("work", rnd() < .7 ? "IN_SUBWAY" : "CYCLING", day(m, dd, 8, 30));
    if (rnd() < .3) { go("cafe", "WALKING", day(m, dd, 12, 30)); go("work", "IN_SUBWAY", day(m, dd, 13, 40)); }
    if (rnd() < .35) go("gym", "WALKING", day(m, dd, 18));
    else if (rnd() < .2) go("friend", "IN_BUS", day(m, dd, 18, 30));
    go("home", here === "gym" ? "WALKING" : "IN_SUBWAY", day(m, dd, 20));
  } else {
    const r = rnd(), [x, ty] = r < .15 ? ["cascais", "IN_TRAIN"] : r < .3 ? ["sintra", "MOTORCYCLING"] : r < .45 ? ["belem", "CYCLING"] : r < .7 ? ["market", "WALKING"] : ["park", "WALKING"];
    go(x, ty, day(m, dd, 11)); go("home", ty, day(m, dd, 16));
  }
}
fs.writeFileSync(new URL("../public/sample/sample-timeline.json", import.meta.url), JSON.stringify({ _sample: true, _note: "FICTIONAL sample data. Not a real person's location history.", semanticSegments: segs, rawSignals: [], userLocationProfile: { frequentPlaces: [] } }));
console.log(segs.length, "segments");
