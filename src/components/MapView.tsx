"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, Map as MLMap, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from "maplibre-gl";
import type * as GeoJSON from "geojson";
import { useEffect, useRef } from "react";
import { boundsOf, type Bounds } from "@/lib/geo";
import { MODES } from "@/lib/modes";
import { Director } from "@/lib/replay";
import { director } from "./MapView.director";
import { placeName } from "@/lib/stats";
import { Trace } from "@/lib/trace";
import type { Journey, LngLat } from "@/lib/types";
import { actions, clock, currentView, setClock, useApp } from "@/store/app";

const STYLES = { dark: "https://tiles.openfreemap.org/styles/dark", light: "https://tiles.openfreemap.org/styles/positron" };
const FONT = ["Noto Sans Regular"];
const EMPTY = { type: "FeatureCollection" as const, features: [] };


type Feature = GeoJSON.Feature;
/** Splits a path at GPS glitches so impossible jumps are never drawn as travel. */
function pieces(j: Journey, coords: LngLat[]): LngLat[][] {
  if (!j.breaks.length) return [coords];
  const cuts = [0, ...j.breaks.filter((b) => b < coords.length), coords.length];
  return cuts.slice(1).map((c, i) => coords.slice(cuts[i], c)).filter((p) => p.length > 1);
}
const line = (j: Journey, coords: LngLat[] = j.path): Feature => ({
  type: "Feature",
  properties: { id: j.id, color: MODES[j.mode].color, dash: j.mode === "walk" ? 1 : !j.hasPath ? 2 : 0 },
  geometry: { type: "MultiLineString", coordinates: pieces(j, coords) },
});
const fc = (features: Feature[]) => ({ type: "FeatureCollection" as const, features });

/** OpenFreeMap's dark style is flat black; lift labels and water so geography stays readable. */
function tune(style: StyleSpecification): StyleSpecification {
  for (const l of style.layers) {
    if (l.type === "background") l.paint = { ...l.paint, "background-color": "#0e1013" };
    if (l.id === "water" && l.type === "fill") l.paint = { ...l.paint, "fill-color": "#1c2631" };
    if (l.id === "waterway" && l.type === "line") l.paint = { ...l.paint, "line-color": "#1c2631" };
    if (l.id === "water_name" && l.type === "symbol") l.paint = { "text-color": "#62748a", "text-halo-color": "#1c2631" };
    if (l.id.startsWith("place_") && l.type === "symbol")
      l.paint = { ...l.paint, "text-color": /city|country/.test(l.id) ? "#b4bac2" : "#7b818a", "text-halo-color": "rgba(11,12,14,.9)" };
  }
  return style;
}

export default function MapView() {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);

  useEffect(() => {
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    const map = new MLMap({
      container: el.current!, style: { version: 8, sources: {}, layers: [] }, center: [78, 24], zoom: 3,
      attributionControl: false, maxPitch: 60, fadeDuration: 150,
    });
    map.addControl(new AttributionControl({ compact: true }), "bottom-right");
    mapRef.current = map;
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __map: map, __tv: { clock, actions, director } }); // for debugging and scripts/record.mjs

    let ready = false, hasGlyphs = false, raf = 0, last = performance.now();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const src = (id: string) => map.getSource(id) as GeoJSONSource | undefined;

    // ── layers ──
    const install = () => {
      if (map.getSource("routes")) return;
      const light = useApp.getState().mapStyle === "light";
      const ink = light ? "#16181b" : "#f4f5f6", paper = light ? "#ffffff" : "#0b0c0e";
      for (const id of ["routes", "trail", "active", "selected", "head", "visited", "heat"]) map.addSource(id, { type: "geojson", data: EMPTY });
      map.addSource("places", {
        type: "geojson", data: EMPTY, cluster: true, clusterRadius: 44, clusterMaxZoom: 14,
        clusterProperties: { visits: ["+", ["get", "visits"]] },
      });
      const width = (k: number) => ["interpolate", ["linear"], ["zoom"], 4, 1.6 * k, 10, 2 * k, 15, 3.6 * k] as never;
      const lines = (source: string, k: number, opacity: number) => {
        const layout = { "line-cap": "round", "line-join": "round" } as const;
        map.addLayer({ id: source + "-line", type: "line", source, filter: ["==", ["get", "dash"], 0], layout, paint: { "line-color": ["get", "color"], "line-width": width(k), "line-opacity": opacity } });
        map.addLayer({ id: source + "-walk", type: "line", source, filter: ["==", ["get", "dash"], 1], layout, paint: { "line-color": ["get", "color"], "line-width": width(k), "line-opacity": opacity, "line-dasharray": [0.1, 2] } });
        map.addLayer({ id: source + "-gap", type: "line", source, filter: ["==", ["get", "dash"], 2], paint: { "line-color": ["get", "color"], "line-width": width(k * 0.8), "line-opacity": opacity * 0.8, "line-dasharray": [3, 3] } });
      };
      map.addLayer({
        id: "heat", type: "heatmap", source: "heat",
        paint: {
          "heatmap-weight": ["get", "w"],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 3, 14, 9, 30, 14, 60],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 3, 0.8, 12, 2],
          "heatmap-opacity": 0.8,
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(15,74,150,0)", 0.2, "rgba(15,74,150,.55)", 0.45, "#257de0", 0.7, "#6aabf1", 1, "#e6f1fe"],
        },
      });
      lines("routes", 1, 0.6);
      lines("trail", 1.1, 0.7);
      map.addLayer({ id: "active-glow", type: "line", source: "active", layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": width(5), "line-blur": 8, "line-opacity": 0.45 } });
      map.addLayer({ id: "active-line", type: "line", source: "active", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": width(1.8) } });
      map.addLayer({ id: "selected-case", type: "line", source: "selected", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ink, "line-width": width(3.4) } });
      map.addLayer({ id: "selected-line", type: "line", source: "selected", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": width(2) } });
      map.addLayer({ id: "visited", type: "circle", source: "visited", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 1.8, 12, 4], "circle-color": ink, "circle-opacity": 0.85, "circle-stroke-width": 1.5, "circle-stroke-color": paper } });
      map.addLayer({ id: "clusters", type: "circle", source: "places", filter: ["has", "point_count"], paint: { "circle-color": light ? "#ffffff" : "#1b1e22", "circle-radius": ["step", ["get", "point_count"], 13, 10, 17, 40, 22], "circle-stroke-width": 1, "circle-stroke-color": light ? "#8b929b" : "#6b727b" } });
      map.addLayer({ id: "places", type: "circle", source: "places", filter: ["!", ["has", "point_count"]], paint: { "circle-color": ink, "circle-radius": ["interpolate", ["linear"], ["get", "visits"], 1, 5, 50, 8, 300, 11], "circle-stroke-width": 2, "circle-stroke-color": paper } });
      if (hasGlyphs) {
        map.addLayer({ id: "cluster-count", type: "symbol", source: "places", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": FONT, "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": ink } });
        map.addLayer({ id: "place-label", type: "symbol", source: "places", minzoom: 11, filter: ["all", ["!", ["has", "point_count"]], ["has", "name"]], layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": ink, "text-halo-color": paper, "text-halo-width": 1.5 } });
      }
      map.addLayer({ id: "selected-place", type: "circle", source: "selected", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 15, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 2, "circle-stroke-color": ink } });
      map.addLayer({ id: "head-halo", type: "circle", source: "head", paint: { "circle-radius": 20, "circle-color": ["get", "color"], "circle-opacity": 0.25, "circle-blur": 0.5 } });
      map.addLayer({ id: "head", type: "circle", source: "head", paint: { "circle-radius": 6.5, "circle-color": "#ffffff", "circle-stroke-width": 3, "circle-stroke-color": ["get", "color"] } });
      ready = true;
      pushData(); applyVisibility(); pushSelection(); resetTrail();
    };

    // ── data ──
    const pushData = () => {
      const s = useApp.getState(), v = currentView();
      if (!ready) return;
      src("routes")!.setData(fc(v ? v.journeys.filter((j) => !s.hidden.includes(j.mode)).map((j) => line(j)) : []));
      src("places")!.setData(fc(v ? v.stats.places.map(({ place: p, visits }) => {
        const n = placeName(p, s.names);
        return { type: "Feature", properties: { key: p.key, visits, ...(n.startsWith("Unnamed") ? {} : { name: n }) }, geometry: { type: "Point", coordinates: p.at } };
      }) : []));
      src("heat")!.setData(fc(v ? v.stats.places.map(({ place: p, visits, ms }) => (
        { type: "Feature", properties: { w: Math.min(1, 0.15 + Math.log10(1 + visits + ms / 36e5) / 3.5) }, geometry: { type: "Point", coordinates: p.at } })) : []));
    };
    const pushSelection = () => {
      const { selected: sel, dataset: d } = useApp.getState();
      if (!ready) return;
      const f: Feature[] = [];
      if (d && sel?.type === "journey") { const j = d.journeys.find((x) => x.id === sel.id); if (j) f.push(line(j)); }
      if (d && sel?.type === "place") f.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: d.places[sel.key].at } });
      src("selected")!.setData(fc(f));
    };
    const applyVisibility = () => {
      if (!ready) return;
      const s = useApp.getState(), live = s.active || !!s.replay;
      const show = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      for (const k of ["line", "walk", "gap"]) {
        show("routes-" + k, s.layers.routes && !s.replay);
        map.setPaintProperty("routes-" + k, "line-opacity", live ? 0.12 : k === "gap" ? 0.45 : 0.6);
        show("trail-" + k, live);
      }
      for (const id of ["clusters", "cluster-count", "places", "place-label"]) show(id, s.layers.places && !live);
      for (const id of ["active-glow", "active-line", "head", "head-halo", "visited"]) show(id, live);
      show("heat", s.layers.heat && !s.replay);
    };

    // ── playhead drawing ──
    // The finished trail is re-uploaded a few times a second; everything newer is drawn in the small "active" source.
    let flushed = -1, safe = -1, flushAt = 0, shown = 0;
    const resetTrail = () => { flushed = safe = -2; flushAt = 0; };
    const drawHead = (now: number) => {
      const v = currentView(), s = useApp.getState();
      if (!v || !ready) return;
      const { trace } = v, t = clock.t, m = trace.at(t);
      if (!m) return;
      const visible = (j: Journey) => !!s.replay || !s.hidden.includes(j.mode);
      const i = trace.journeyIndex(t);
      const done = i >= 0 && trace.journeys[i].end <= t ? i : Math.max(-1, i - 1);
      if (done !== flushed && (now - flushAt > 350 || done < flushed || flushed === -2)) {
        const jump = done < flushed || flushed === -2;
        src("trail")!.setData(fc(trace.journeys.slice(0, done + 1).filter(visible).map((j) => line(j))));
        const seen = new Map<string, LngLat>();
        for (const x of trace.visits) { if (x.start > t) break; seen.set(x.placeKey, x.at); }
        src("visited")!.setData(fc([...seen.values()].map((c) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } }))));
        safe = jump ? done : flushed; // keep drawing the last batch until the new trail has rendered
        flushed = done; flushAt = now;
      }
      const act = trace.journeys.slice(Math.max(0, safe + 1), done + 1).filter(visible).slice(-60).map((j) => line(j));
      if (m.journey && visible(m.journey)) act.push(line(m.journey, Trace.partial(m.journey, t)));
      src("active")!.setData(fc(act));
      const color = m.journey ? MODES[m.journey.mode].color : "#c9ced4";
      src("head")!.setData(fc([{ type: "Feature", properties: { color }, geometry: { type: "Point", coordinates: m.at } }]));
      return m;
    };

    // ── camera ──
    const pad = () => {
      const s = useApp.getState(), wide = innerWidth >= 900;
      return { top: 70, right: 60, bottom: wide ? 210 : 250, left: wide && s.sidebar ? 400 : 60 };
    };
    const fit = (b: Bounds | null, maxZoom = 14, duration = 1100) => {
      if (!b) return;
      const p = innerWidth < 900 ? { top: useApp.getState().selected ? innerHeight * 0.42 + 80 : 80, right: 30, bottom: 220, left: 30 } : pad();
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: p, maxZoom, duration, pitch: 0, bearing: 0 });
    };
    const fitView = (duration?: number) => {
      const v = currentView();
      if (v) fit(boundsOf([...v.visits.map((x) => x.at), ...v.journeys.flatMap((j) => j.path)]), 14, duration);
    };
    let idleUntil = 0; // after a manual pan, stop following for a moment
    const user = () => { idleUntil = performance.now() + 4000; };
    map.on("dragstart", user); map.on("wheel", user); map.on("touchstart", user);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = useApp.getState();
      if (!ready) return;
      if (s.replay) {
        const d = director.current;
        if (!d || s.replay.done) return;
        if (!s.replay.paused) {
          const f = Math.min(d.duration, clock.film + dt);
          setClock(d.timeAt(f), f);
        }
        drawHead(now);
        map.jumpTo(d.cam(clock.film));
        if (clock.film >= d.duration) {
          actions.patchReplay({ done: true });
          fitView(2600);
        }
        return;
      }
      if (!s.active) return;
      const v = currentView();
      if (!v) return;
      if (s.playing) {
        const end = Math.min(v.trace.t1, v.axis.t1), t = Math.min(end, clock.t + dt * s.speed * 1000);
        setClock(t);
        if (t >= end) actions.pause();
      }
      if (!s.playing && clock.t === shown) return;
      shown = clock.t;
      const m = drawHead(now);
      if (m && s.follow && now > idleUntil) {
        // Frame the current trip; wide trips and fast playback pull the camera out.
        const b = m.journey ? boundsOf(m.journey.path)! : null;
        const p = pad();
        const cam = b ? map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: p, maxZoom: 13.5 }) : null;
        const cap = s.speed > 2e5 ? 11 : s.speed > 5e4 ? 12 : 13.5;
        const zoom = Math.min(cap, cam?.zoom ?? Math.max(11.5, map.getZoom()));
        const c = map.getCenter(), k = 1 - Math.exp(-dt * (s.playing ? 2.2 : 60));
        // shift the target so it sits in the middle of the uncovered part of the screen
        const scale = 512 * 2 ** map.getZoom();
        const lng = m.at[0] - (((p.left - p.right) / 2) * 360) / scale;
        const lat = m.at[1] - (((p.bottom - p.top) / 2) * 360 * Math.cos((m.at[1] * Math.PI) / 180)) / scale;
        map.jumpTo({ center: [c.lng + (lng - c.lng) * k, c.lat + (lat - c.lat) * k], zoom: map.getZoom() + (zoom - map.getZoom()) * k * 0.6 });
      }
    };
    raf = requestAnimationFrame(frame);

    // ── basemap ──
    let styleJob = 0;
    const loadStyle = async () => {
      const job = ++styleJob, which = useApp.getState().mapStyle;
      ready = false;
      let style: StyleSpecification;
      try {
        const r = await fetch(STYLES[which], { signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error();
        style = await r.json();
        hasGlyphs = true;
        if (which === "dark") style = tune(style);
        actions.set({ mapNotice: null });
      } catch {
        hasGlyphs = false;
        style = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": which === "dark" ? "#0b0c0e" : "#f3f4f5" } }] };
        actions.set({ mapNotice: "Background map unavailable. Your routes and places still work offline." });
      }
      if (job !== styleJob) return;
      map.once("style.load", install);
      map.setStyle(style, { diff: false });
    };
    loadStyle();

    // ── picking ──
    const PLACES = ["places", "clusters"], ROUTES = ["routes-line", "routes-walk", "routes-gap"];
    const pick = (p: { x: number; y: number }, layers: string[], r: number) => {
      const ids = layers.filter((l) => map.getLayer(l));
      return ids.length ? map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: ids })[0] : undefined;
    };
    map.on("click", async (e) => {
      const s = useApp.getState();
      if (!ready || s.replay) return;
      const r = matchMedia("(pointer: coarse)").matches ? 14 : 6;
      const p = pick(e.point, PLACES, r);
      if (p?.properties.cluster_id !== undefined) {
        const zoom = await src("places")!.getClusterExpansionZoom(p.properties.cluster_id);
        map.easeTo({ center: (p.geometry as GeoJSON.Point).coordinates as LngLat, zoom: zoom + 0.4, duration: 700 });
      } else if (p) actions.select({ type: "place", key: p.properties.key });
      else {
        const j = pick(e.point, ROUTES, r);
        actions.select(j ? { type: "journey", id: j.properties.id } : null);
      }
    });
    map.on("mousemove", (e) => {
      if (!ready || useApp.getState().replay || map.isMoving()) return;
      map.getCanvas().style.cursor = pick(e.point, [...PLACES, ...ROUTES], 5) ? "pointer" : "";
    });

    // ── react to state ──
    let first = true;
    const unsub = useApp.subscribe((s, p) => {
      if (s.mapStyle !== p.mapStyle) return void loadStyle();
      if (s.dataset !== p.dataset || s.range !== p.range || s.hidden !== p.hidden || s.names !== p.names) { pushData(); resetTrail(); shown = 0; }
      if ((s.dataset !== p.dataset || s.range !== p.range) && !s.replay) fitView();
      if (s.replay?.run !== p.replay?.run) {
        const v = currentView();
        director.current = s.replay && v && s.dataset
          ? new Director(v.trace, v.axis, s.dataset, s.replay.seconds, { w: innerWidth, h: innerHeight }, reduced.matches) : null;
        resetTrail(); shown = 0;
        if (!s.replay) fitView();
      }
      if (s.layers !== p.layers || s.active !== p.active || s.replay !== p.replay) { if (s.active !== p.active) { resetTrail(); shown = 0; } applyVisibility(); }
      if (s.selected !== p.selected) pushSelection();
      if (s.focus && s.focus !== p.focus) fit(s.focus.bounds, s.focus.maxZoom);
    });
    if (first) { first = false; fitView(0); }
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el.current!);
    return () => { cancelAnimationFrame(raf); unsub(); ro.disconnect(); map.remove(); director.current = null; };
  }, []);

  // The wrapper owns positioning: MapLibre forces position: relative on its own container.
  return <div className="absolute inset-0"><div ref={el} className="h-full w-full" role="application" aria-label="Map of your location history" /></div>;
}
