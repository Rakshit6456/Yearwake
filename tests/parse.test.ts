import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { Geocoder } from "../src/lib/geocode";
import { Collector, detectFormat, parseCoord, parseTime } from "../src/lib/parse";
import { computeStats, datasetRange, filterRange, placeName } from "../src/lib/stats";
import { fmtTime, isoDay, localDay, offsetAt } from "../src/lib/time";

const geo = new Geocoder(JSON.parse(fs.readFileSync("public/geo/cities.json", "utf8")));
const load = (j: unknown, g: Geocoder | null = null) => {
  const c = new Collector(g);
  const f = c.add(j);
  return c.finish(["t.json"], [f], false);
};

describe("coordinates and time", () => {
  it("reads every coordinate notation", () => {
    expect(parseCoord("28.6139°, 77.2090°")).toEqual([77.209, 28.6139]);
    expect(parseCoord("geo:-33.86,151.2")).toEqual([151.2, -33.86]);
    expect(parseCoord({ latitudeE7: 407127760, longitudeE7: -740059740 })).toEqual([-74.005974, 40.712776]);
    expect(parseCoord({ latE7: 407127760, lngE7: 3554907556 })![0]).toBeCloseTo(-74.006, 3); // 32-bit overflow
    for (const bad of ["", "x", "91°, 10°", null, {}, "0°, 0°"]) expect(parseCoord(bad)).toBeNull();
  });
  it("parses ISO and millisecond timestamps", () => {
    expect(parseTime("2026-01-01T00:00:00.000+05:30")).toBe(Date.UTC(2025, 11, 31, 18, 30));
    expect(parseTime("1500000000000")).toBe(1500000000000);
    expect(parseTime("nope")).toBeNull();
  });
  it("uses the place's own timezone, including DST", () => {
    expect(offsetAt([-74, 40.7], Date.UTC(2026, 0, 1))).toBe(-300);
    expect(offsetAt([-74, 40.7], Date.UTC(2026, 6, 1))).toBe(-240);
    expect(offsetAt([77.2, 28.6], Date.UTC(2026, 6, 1))).toBe(330);
  });
});

describe("Android", () => {
  const j = {
    semanticSegments: [
      { startTime: "2026-01-01T01:00:00.000+05:30", endTime: "2026-01-01T02:00:00.000+05:30", startTimeTimezoneUtcOffsetMinutes: 330, endTimeTimezoneUtcOffsetMinutes: 330,
        visit: { hierarchyLevel: 0, topCandidate: { placeId: "A", semanticType: "INFERRED_HOME", placeLocation: { latLng: "28.61°, 77.20°" } } } },
      { startTime: "2026-01-01T02:00:00.000+05:30", endTime: "2026-01-01T03:00:00.000+05:30",
        activity: { start: { latLng: "28.61°, 77.20°" }, end: { latLng: "28.65°, 77.25°" }, distanceMeters: 9000, topCandidate: { type: "IN_SUBWAY" } } },
      { startTime: "2026-01-01T02:00:00.000+05:30", endTime: "2026-01-01T04:00:00.000+05:30",
        timelinePath: [{ point: "28.63°, 77.22°", time: "2026-01-01T02:30:00.000+05:30" }, { point: "28.7°, 77.3°", time: "2026-01-01T03:30:00.000+05:30" }] },
      { startTime: "2026-01-02T02:00:00.000+05:30", endTime: "2026-01-02T02:10:00.000+05:30",
        activity: { start: { latLng: "28.61°, 77.20°" }, end: { latLng: "28.65°, 77.25°" }, distanceMeters: 9000, topCandidate: { type: "WALKING" } } },
      { startTime: "bad", endTime: "2026", visit: {} }, null, { startTime: "2026-01-03T00:00:00Z", endTime: "2026-01-04T00:00:00Z", timelineMemory: {} },
    ],
  };
  it("attaches only the path points inside each journey", () => {
    const d = load(j);
    expect(d.journeys[0].path).toEqual([[77.2, 28.61], [77.22, 28.63], [77.25, 28.65]]);
    expect(d.journeys[0].mode).toBe("metro");
    expect(d.skipped).toBe(2);
  });
  it("keeps the local calendar day (Jan 1 in India is Dec 31 in UTC)", () => {
    const v = load(j).visits[0];
    expect(isoDay(localDay(v.start, v.startOff))).toBe("2026-01-01");
    expect(fmtTime(v.start, v.startOff)).toBe("01:00");
  });
  it("withholds implausible distances (54 km/h walk)", () => {
    const d = load(j);
    expect(d.journeys[1].distance).toBeNull();
    const r = datasetRange(d), f = filterRange(d, r), s = computeStats(d, f.visits, f.journeys, r);
    expect(s.distance).toBe(9000);
    expect(s.distanceExcluded).toBe(1);
  });
  it("cuts impossible GPS jumps and rejects distances the trace contradicts", () => {
    const at = (min: number) => new Date(Date.UTC(2026, 0, 5) + min * 6e4).toISOString();
    const d = load({ semanticSegments: [
      { startTime: at(0), endTime: at(300), activity: { start: { latLng: "48.9°, 2.4°" }, end: { latLng: "45.8°, 4.8°" }, distanceMeters: 40000, topCandidate: { type: "IN_PASSENGER_VEHICLE" } } },
      { startTime: at(0), endTime: at(300), timelinePath: [{ point: "43.3°, 5.4°", time: at(1) }, { point: "44.0°, 4.9°", time: at(120) }] },
    ] });
    expect(d.journeys[0]).toMatchObject({ breaks: [1], distance: null, distanceIssue: "conflict" });
  });
  it("does not invent place names", () => {
    const d = load({ semanticSegments: [{ ...j.semanticSegments[0], visit: { topCandidate: { placeId: "B", semanticType: "UNKNOWN", placeLocation: { latLng: "28.61°, 77.20°" } } } }] });
    expect(placeName(d.places.B, {})).toBe("Unnamed place");
    expect(placeName(d.places.B, { B: "Library" })).toBe("Library");
  });
});

describe("other formats", () => {
  it("iPhone", () => {
    const d = load([
      { startTime: "2026-03-01T09:00:00.000+01:00", endTime: "2026-03-01T10:00:00.000+01:00", visit: { hierarchyLevel: "0", topCandidate: { placeID: "X", semanticType: "Home", placeLocation: "geo:52.52,13.40" } } },
      { startTime: "2026-03-01T10:00:00.000+01:00", endTime: "2026-03-01T11:00:00.000+01:00", activity: { start: "geo:52.52,13.40", end: "geo:52.40,13.06", distanceMeters: "30000.5", topCandidate: { type: "in passenger vehicle" } } },
      { startTime: "2026-03-01T10:00:00.000+01:00", endTime: "2026-03-01T12:00:00.000+01:00", timelinePath: [{ point: "geo:52.45,13.2", durationMinutesOffsetFromStartTime: "20" }] },
    ]);
    expect(d.formats).toEqual(["ios"]);
    expect(d.journeys[0]).toMatchObject({ mode: "drive", distance: 30000.5, hasPath: true });
    expect(d.places.X.semantic).toBe("HOME");
  });
  it("iPhone files holding only paths, with UTC times and text offsets", () => {
    const seg = (h: number, pts: [string, string][]) => ({
      startTime: `2025-07-29T${h}:00:00.000Z`, endTime: `2025-07-29T${h + 2}:00:00.000Z`,
      timelinePath: pts.map(([point, m]) => ({ point, durationMinutesOffsetFromStartTime: m })),
    });
    const d = load([seg(13, [["geo:29.7253,-95.4822", "1"], ["geo:29.7356,-95.4779", "5"]])]);
    expect(d.formats).toEqual(["ios"]);
    expect(d.journeys).toHaveLength(1);
    expect(d.journeys[0].derived).toBe(true);
    expect(d.journeys[0].startOff).toBe(-300); // Houston in summer, though the file says UTC
  });
  it("legacy Takeout, with names and UTC timestamps", () => {
    const d = load({ timelineObjects: [
      { placeVisit: { location: { latitudeE7: 407127760, longitudeE7: -740059740, name: "City Hall", address: "NY", placeId: "C" }, duration: { startTimestamp: "2020-07-01T02:00:00Z", endTimestamp: "2020-07-01T03:00:00Z" } } },
      { activitySegment: { startLocation: { latitudeE7: 407127760, longitudeE7: -740059740 }, endLocation: { latitudeE7: 407580000, longitudeE7: -739855000 }, duration: { startTimestampMs: "1593572400000", endTimestampMs: "1593574200000" }, activityType: "CYCLING", waypointPath: { waypoints: [{ latE7: 407300000, lngE7: -739900000 }] } } },
    ] });
    expect(d.places.C.name).toBe("City Hall");
    expect(isoDay(localDay(d.visits[0].start, d.visits[0].startOff))).toBe("2020-06-30");
    expect(d.journeys[0].distanceSource).toBe("path");
  });
  it("raw Records.json: derives stops and never bridges long gaps", () => {
    const at = (min: number, lat: number) => ({ latitudeE7: lat * 1e7, longitudeE7: 77e7, timestamp: new Date(Date.UTC(2021, 0, 1) + min * 6e4).toISOString() });
    const d = load({ locations: [at(0, 28), at(10, 28), at(20, 28), at(30, 28.02), at(40, 28.04), at(400, 29), at(420, 29)] });
    expect(d.visits).toHaveLength(2);
    expect(d.visits.every((v) => v.derived)).toBe(true);
    expect(d.journeys).toHaveLength(1);
  });
  it("rejects what is not a timeline and merges duplicates", () => {
    expect(detectFormat({ hello: 1 })).toBeNull();
    expect(detectFormat([1, 2])).toBeNull();
    expect(() => load({ hello: 1 })).toThrow(/not a Google Timeline/);
    expect(() => load({ semanticSegments: [] })).toThrow(/no usable/);
    const c = new Collector(null), s = JSON.parse(fs.readFileSync("public/sample/sample-timeline.json", "utf8"));
    c.add(s); c.add(s);
    const d = c.finish(["a", "b"], ["android"], true);
    expect(d.duplicates).toBe(d.visits.length + d.journeys.length);
  });
});

describe("geocoder and sample", () => {
  it("finds the right city, or none", () => {
    expect(geo.lookup([-0.1276, 51.5072])).toEqual({ city: "London", country: "GB" });
    expect(geo.lookup([-74.06, 40.72])!.city).toBe("Jersey City"); // beside New York, but in New Jersey
    expect(geo.lookup([77.216, 28.63])!.city).toMatch(/Delhi/);
    expect(geo.lookup([-118.49, 34.01])!.city).toBe("Santa Monica");
    expect(geo.lookup([-9.1342, 38.7742])!.city).toBe("Lisbon"); // airport
    expect(geo.lookup([-73.9855, 40.758])!.city).toMatch(/^New York/);
    expect(geo.lookup([139.7, 35.66])!.city).toBe("Tokyo");
    expect(geo.lookup([-40, 30])).toBeNull();
  });
  it("sample covers several countries and every record parses", () => {
    const d = load(JSON.parse(fs.readFileSync("public/sample/sample-timeline.json", "utf8")), geo);
    const r = datasetRange(d), f = filterRange(d, r), s = computeStats(d, f.visits, f.journeys, r);
    expect(d.skipped).toBe(0);
    expect(s.distanceExcluded).toBe(0);
    expect(s.countries.map((c) => c.code).sort()).toEqual(["ES", "JP", "PT", "US"]);
  });
});

// Opt-in: TIMELINE_FILE=/path/to/export npm test. Prints aggregates only.
describe.skipIf(!process.env.TIMELINE_FILE)("real export", () => {
  it("parses completely", () => {
    const j = JSON.parse(fs.readFileSync(process.env.TIMELINE_FILE!, "utf8"));
    const t0 = performance.now(), d = load(j, geo), ms = performance.now() - t0;
    const r = datasetRange(d);
    console.log({ ms: Math.round(ms), range: [isoDay(r.from), isoDay(r.to)], v: d.visits.length, j: d.journeys.length, skipped: d.skipped, dup: d.duplicates });
    for (const y of [2023, 2024, 2025, 2026]) {
      const q = { from: Date.UTC(y, 0, 1) / 864e5, to: Date.UTC(y, 11, 31) / 864e5 };
      const f = filterRange(d, q), s = computeStats(d, f.visits, f.journeys, q);
      console.log(y, { places: s.places.length, visits: s.visits, journeys: s.journeys, km: Math.round((s.distance ?? 0) / 1000), ex: s.distanceExcluded, top: s.activeMonth?.month, cities: s.cities.map((c) => `${c.name}:${c.days}`).join(" "), countries: s.countries, noPath: f.journeys.filter((x) => !x.hasPath).length });
    }
    expect(d.skipped).toBe(0);
  });
});
