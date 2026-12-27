import { create } from "zustand";
import type { Bounds } from "@/lib/geo";
import { boundsOf } from "@/lib/geo";
import { loadDataset, saveDataset, wipeDataset } from "@/lib/persist";
import { computeStats, datasetRange, filterRange, yearsOf, type Range } from "@/lib/stats";
import { DAY, dayFromYMD } from "@/lib/time";
import { Trace } from "@/lib/trace";
import type { Dataset, LngLat, Mode } from "@/lib/types";
import type { ParseRequest, ParseResponse } from "@/workers/parse.worker";

export type Selection = { type: "place"; key: string } | { type: "journey"; id: string } | null;
export type Tab = "overview" | "places" | "days";
export interface Focus { nonce: number; bounds: Bounds; maxZoom: number }

interface State {
  status: "boot" | "empty" | "loading" | "ready";
  progress: string;
  error: string | null;
  warnings: string[];
  dataset: Dataset | null;
  names: Record<string, string>;
  remember: boolean;
  range: Range;
  hidden: Mode[];
  mapStyle: "dark" | "light";
  layers: { routes: boolean; places: boolean; heat: boolean };
  playing: boolean;
  active: boolean; // a playhead is on the map
  speed: number; // timeline seconds per real second
  follow: boolean;
  selected: Selection;
  sidebar: boolean;
  tab: Tab;
  focus: Focus | null;
  replay: { year: number; seconds: number; paused: boolean; done: boolean; run: number } | null;
  mapNotice: string | null;
}
const initial: State = {
  status: "boot", progress: "", error: null, warnings: [], dataset: null, names: {}, remember: false,
  range: { from: 0, to: 0 }, hidden: [], mapStyle: "dark", layers: { routes: true, places: true, heat: false },
  playing: false, active: false, speed: 86400, follow: true, selected: null, sidebar: true, tab: "overview", focus: null, replay: null, mapNotice: null,
};
export const useApp = create<State>(() => initial);
const set = useApp.setState, get = useApp.getState;

// ── Playhead. Lives outside React so 60 fps updates do not re-render the UI. ──
export const clock = { t: 0, film: 0, subs: new Set<() => void>() };
export function setClock(t: number, film = clock.film) {
  clock.t = t; clock.film = film;
  clock.subs.forEach((f) => f());
}

// ── Derived slice for the current range, shared by every component ──
function buildView(d: Dataset, r: Range) {
  const f = filterRange(d, r);
  const trace = new Trace(f.visits, f.journeys);
  const off = f.visits[0]?.startOff ?? f.journeys[0]?.startOff ?? 0;
  return { ...f, trace, stats: computeStats(d, f.visits, f.journeys, r), axis: { t0: r.from * DAY - off * 6e4, t1: (r.to + 1) * DAY - off * 6e4 } };
}
export type View = ReturnType<typeof buildView>;
let memo: { d: Dataset; from: number; to: number; v: View } | null = null;
export function viewOf(d: Dataset, r: Range): View {
  if (memo && memo.d === d && memo.from === r.from && memo.to === r.to) return memo.v;
  memo = { d, from: r.from, to: r.to, v: buildView(d, r) };
  return memo.v;
}
export function useView(): View | null {
  const d = useApp((s) => s.dataset), r = useApp((s) => s.range);
  return d ? viewOf(d, r) : null;
}
export const currentView = () => { const s = get(); return s.dataset ? viewOf(s.dataset, s.range) : null; };

const NAMES = "tv.names";
function pickYear(d: Dataset) {
  const ys = yearsOf(d);
  return ys.includes(2026) ? 2026 : ys[0];
}
function show(d: Dataset, warnings: string[], remember: boolean) {
  const y = pickYear(d);
  let names = {};
  try { if (!d.isSample) names = JSON.parse(localStorage.getItem(NAMES) ?? "{}"); } catch {}
  set({
    ...initial, names, remember, mapStyle: get().mapStyle, status: "ready", dataset: d, warnings,
    range: { from: dayFromYMD(y, 0, 1), to: dayFromYMD(y, 11, 31) },
    sidebar: window.innerWidth >= 900,
  });
}

let worker: Worker | null = null;
export const actions = {
  async boot() {
    if (get().status !== "boot") return;
    try {
      const d = await loadDataset();
      if (d?.version === 3) return show(d, [], true);
    } catch {}
    set({ status: "empty" });
  },
  importFiles(files: File[], opts: { sample?: boolean; remember?: boolean } = {}) {
    const json = files.filter((f) => /\.(json|zip)$/i.test(f.name) || f.type === "application/json");
    if (!json.length) return set({ status: "empty", error: "Choose a .json file exported from Google Maps Timeline." });
    worker?.terminate();
    const w = (worker = new Worker(new URL("../workers/parse.worker.ts", import.meta.url), { type: "module" }));
    set({ status: "loading", error: null, progress: "Opening file" });
    const fail = (error: string) => { w.terminate(); set({ status: "empty", error }); };
    w.onerror = () => fail("The file could not be processed. It may be too large for this browser tab.");
    w.onmessage = (e: MessageEvent<ParseResponse>) => {
      const m = e.data;
      if (m.type === "progress") return set({ progress: m.label });
      if (m.type === "error") return fail(m.message);
      w.terminate();
      const remember = !!opts.remember && !m.dataset.isSample;
      show(m.dataset, m.warnings, remember);
      if (remember) actions.setRemember(true);
    };
    w.postMessage({ files: json, origin: location.origin, sample: !!opts.sample } satisfies ParseRequest);
  },
  async loadSample() {
    set({ status: "loading", error: null, progress: "Loading sample year" });
    try {
      const r = await fetch("/sample/sample-timeline.json");
      if (!r.ok) throw new Error();
      actions.importFiles([new File([await r.blob()], "sample-timeline.json", { type: "application/json" })], { sample: true });
    } catch { set({ status: "empty", error: "The sample file could not be loaded." }); }
  },
  async setRemember(on: boolean) {
    const d = get().dataset;
    try {
      if (on && d) await saveDataset(d);
      else await wipeDataset();
      set({ remember: on });
    } catch { set({ remember: false, warnings: ["This browser did not allow saving on this device."] }); }
  },
  async clearAll() {
    worker?.terminate();
    let error: string | null = null;
    try { await wipeDataset(); } catch { error = "The saved copy could not be removed. Clear this site's data in your browser settings."; }
    try { localStorage.removeItem(NAMES); } catch {}
    memo = null;
    setClock(0, 0);
    set({ ...initial, status: "empty", error });
  },
  rename(key: string, name: string) {
    const names = { ...get().names };
    if (name.trim()) names[key] = name.trim().slice(0, 80);
    else delete names[key];
    set({ names });
    if (!get().dataset?.isSample) try { localStorage.setItem(NAMES, JSON.stringify(names)); } catch {}
  },
  setRange(r: Range) {
    const from = Math.min(r.from, r.to), to = Math.max(r.from, r.to);
    const days = to - from + 1; // a sensible default pace for the length on screen
    set({ range: { from, to }, speed: days <= 2 ? 3600 : days <= 45 ? 21600 : 86400, playing: false, active: false, selected: null });
  },
  setYear(y: number | "all") {
    const d = get().dataset;
    if (!d) return;
    actions.setRange(y === "all" ? datasetRange(d) : { from: dayFromYMD(y, 0, 1), to: dayFromYMD(y, 11, 31) });
  },
  toggleMode(m: Mode) {
    const h = get().hidden;
    set({ hidden: h.includes(m) ? h.filter((x) => x !== m) : [...h, m] });
  },
  play() {
    const v = currentView();
    if (!v || v.trace.empty) return;
    if (!get().active || clock.t >= Math.min(v.trace.t1, v.axis.t1)) setClock(Math.max(v.trace.t0, v.axis.t0));
    set({ playing: true, active: true, selected: null });
  },
  pause: () => set({ playing: false }),
  seek(t: number) {
    const v = currentView();
    if (!v || v.trace.empty) return;
    set({ active: true });
    setClock(Math.max(v.axis.t0, Math.min(v.axis.t1, t)));
  },
  exitPlayhead: () => set({ playing: false, active: false }),
  select(s: Selection, focus = false) {
    set({ selected: s, ...(s ? { playing: false } : {}) });
    const d = get().dataset;
    if (!s || !focus || !d) return;
    const pts: LngLat[] = s.type === "place" ? [d.places[s.key].at] : d.journeys.find((j) => j.id === s.id)?.path ?? [];
    const b = boundsOf(pts);
    if (b) set({ focus: { nonce: Date.now(), bounds: b, maxZoom: 15 }, ...(innerWidth < 900 ? { sidebar: false } : {}) });
  },
  startReplay(seconds = 120) {
    const { dataset, range } = get();
    if (!dataset) return;
    const y = new Date(range.to * DAY).getUTCFullYear();
    const ys = yearsOf(dataset), year = ys.includes(y) ? y : ys[0];
    set({ playing: false, active: false, selected: null, range: { from: dayFromYMD(year, 0, 1), to: dayFromYMD(year, 11, 31) } });
    if (currentView()!.trace.empty) return;
    setClock(0, 0);
    set({ replay: { year, seconds, paused: false, done: false, run: Date.now() } });
  },
  patchReplay(p: Partial<NonNullable<State["replay"]>>) {
    const r = get().replay;
    if (r) set({ replay: { ...r, ...p } });
  },
  endReplay: () => set({ replay: null }),
  set,
};
