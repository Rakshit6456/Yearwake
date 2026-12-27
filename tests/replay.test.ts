import fs from "node:fs";
import { expect, it } from "vitest";
import { Geocoder } from "../src/lib/geocode";
import { Collector } from "../src/lib/parse";
import { Director } from "../src/lib/replay";
import { filterRange } from "../src/lib/stats";
import { Trace } from "../src/lib/trace";

it("replay covers the year in order, on time, with a smooth camera", () => {
  const c = new Collector(new Geocoder(JSON.parse(fs.readFileSync("public/geo/cities.json", "utf8"))));
  c.add(JSON.parse(fs.readFileSync("public/sample/sample-timeline.json", "utf8")));
  const d = c.finish(["s"], ["android"], true), r = { from: Date.UTC(2026, 0, 1) / 864e5, to: Date.UTC(2026, 11, 31) / 864e5 };
  const f = filterRange(d, r), tr = new Trace(f.visits, f.journeys);
  const D = new Director(tr, { t0: r.from * 864e5, t1: (r.to + 1) * 864e5 }, d, 120, { w: 1440, h: 900 });
  expect(D.duration).toBeCloseTo(120, 0);
  expect(D.months.map((m) => m.month)).toEqual([...Array(12).keys()]);
  expect(D.captions.map((x) => x.title)).toEqual(expect.arrayContaining(["Kyoto", "Porto", "Madrid"]));
  let t = -Infinity, prev = D.cam(0);
  for (let x = 0; x <= D.duration; x += 1 / 60) {
    const n = D.timeAt(x);
    expect(n).toBeGreaterThanOrEqual(t);
    t = n;
    const cam = D.cam(x);
    // no visible jolts: centre moves by a small fraction of the viewport per frame
    const px = (Math.abs(cam.center[0] - prev.center[0]) / 360) * 512 * 2 ** cam.zoom;
    expect(px).toBeLessThan(1440 * 0.05);
    const at = tr.at(n)!.at, dx = (Math.abs(at[0] - cam.center[0]) / 360) * 512 * 2 ** cam.zoom;
    expect(dx).toBeLessThan(1440 * 0.5); // the marker never leaves the frame
    expect(Math.abs(cam.zoom - prev.zoom)).toBeLessThan(0.2);
    prev = cam;
  }
});
