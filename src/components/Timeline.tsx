"use client";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, Clapperboard, LocateFixed, Pause, Play, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { MODES } from "@/lib/modes";
import { datasetRange, placeName, yearsOf } from "@/lib/stats";
import { DAY, dayFromYMD, fmtDay, fmtTime, isoDay, localDay, MONTHS, MONTHS_LONG, monthOfDay, parseIsoDay, yearOfDay } from "@/lib/time";
import { actions, useApp, useView, type View } from "@/store/app";
import { useClock } from "./hooks";
import { rangeLabel } from "./Sidebar";

const SPEEDS: [number, string][] = [[600, "10 min/s"], [3600, "1 hour/s"], [21600, "6 hours/s"], [86400, "1 day/s"], [259200, "3 days/s"], [604800, "1 week/s"]];

export default function Timeline() {
  const d = useApp((s) => s.dataset), range = useApp((s) => s.range), sidebar = useApp((s) => s.sidebar);
  const playing = useApp((s) => s.playing), speed = useApp((s) => s.speed), follow = useApp((s) => s.follow), active = useApp((s) => s.active);
  const view = useView();
  const [cal, setCal] = useState(false);
  const years = useMemo(() => (d ? yearsOf(d) : []), [d]);
  const full = useMemo(() => (d ? datasetRange(d) : null), [d]);
  if (!d || !view || !full) return null;
  const y0 = yearOfDay(range.from), y1 = yearOfDay(range.to);
  const year = y0 === y1 ? y0 : null;
  const month = year !== null && monthOfDay(range.from) === monthOfDay(range.to) ? monthOfDay(range.from) : null;
  const setMonth = (m: number | null) => {
    const y = year ?? years[0];
    actions.setRange(m === null ? { from: dayFromYMD(y, 0, 1), to: dayFromYMD(y, 11, 31) } : { from: dayFromYMD(y, m, 1), to: dayFromYMD(y, m + 1, 0) });
  };
  const wholeYear = year !== null && isoDay(range.from).endsWith("01-01") && isoDay(range.to).endsWith("12-31");
  return (
    <motion.section aria-label="Timeline" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
      className={`glass absolute bottom-3 right-3 z-10 rounded-2xl p-3 transition-[left] duration-300 ${sidebar ? "left-[364px] max-[899px]:hidden" : "left-3 min-[1100px]:left-[max(12px,calc(50%-520px))] min-[1100px]:right-[max(12px,calc(50%-520px))]"}`}>
      <div className="flex items-center gap-1.5">
        <select aria-label="Year" className="field num !px-2 font-medium" value={year ?? "all"} onChange={(e) => actions.setYear(e.target.value === "all" ? "all" : +e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}<option value="all">All years</option>
        </select>
        <div className="noscroll flex min-w-0 flex-1 overflow-x-auto" role="group" aria-label="Month">
          <button className="btn !h-8 !px-2.5" aria-pressed={wholeYear} onClick={() => setMonth(null)}>Year</button>
          {MONTHS.map((m, i) => {
            const y = year ?? years[0], out = dayFromYMD(y, i + 1, 0) < full.from || dayFromYMD(y, i, 1) > full.to;
            return <button key={m} className="btn !h-8 min-w-[42px] flex-1 !px-1.5" disabled={out} aria-pressed={month === i} aria-label={`${MONTHS_LONG[i]} ${y}`} onClick={() => setMonth(month === i && range.to - range.from >= 27 ? null : i)}>{m}</button>;
          })}
        </div>
        <div className="relative">
          <button className="btn border border-line !px-2.5" aria-expanded={cal} onClick={() => setCal(!cal)} aria-label="Choose dates"><CalendarDays size={14} /><span className="num hidden min-[1240px]:inline">{rangeLabel(range.from, range.to)}</span></button>
          <AnimatePresence>{cal && <Dates full={full} close={() => setCal(false)} />}</AnimatePresence>
        </div>
      </div>

      <Scrubber view={view} />

      <div className="flex items-center gap-1.5">
        <button className="btn btn-solid !w-9 !px-0" disabled={view.trace.empty} onClick={playing ? actions.pause : actions.play} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>
        <Now view={view} />
        {active && <button className="btn !px-2" onClick={actions.exitPlayhead} aria-label="Exit playback" title="Exit playback"><X size={15} /></button>}
        <button className="btn !px-2.5" aria-pressed={follow} onClick={() => actions.set({ follow: !follow })} aria-label="Follow on map" title="Follow on map"><LocateFixed size={15} /></button>
        <select aria-label="Playback speed" className="field num !px-1.5" value={speed} onChange={(e) => actions.set({ speed: +e.target.value })}>{SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button className="btn border border-line !text-ink" onClick={() => actions.startReplay()} aria-label="Year Replay"><Clapperboard size={14} /><span className="hidden min-[560px]:inline">Year Replay</span></button>
      </div>
    </motion.section>
  );
}

function Dates({ full, close }: { full: { from: number; to: number }; close: () => void }) {
  const range = useApp((s) => s.range);
  const [from, setFrom] = useState(isoDay(Math.max(range.from, full.from))), [to, setTo] = useState(isoDay(Math.min(range.to, full.to)));
  const a = parseIsoDay(from), b = parseIsoDay(to), lim = { min: isoDay(full.from), max: isoDay(full.to) };
  const bad = a === null || b === null || a > b;
  const L = ({ t, v, f }: { t: string; v: string; f: (x: string) => void }) => <label className="flex items-center justify-between gap-3 text-dim">{t}<input type="date" className="field num w-[158px]" {...lim} value={v} onChange={(e) => f(e.target.value)} /></label>;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="glass absolute bottom-11 right-0 z-30 w-[260px] rounded-xl !bg-[#131518] p-4">
      <div className="space-y-2">{L({ t: "From", v: from, f: setFrom })}{L({ t: "To", v: to, f: setTo })}</div>
      {bad && <p className="mt-2 text-[12px] text-[#ffb4b4]">The start date must be on or before the end date.</p>}
      <button className="btn btn-solid mt-3 w-full" disabled={bad} onClick={() => { actions.setRange({ from: a!, to: b! }); close(); }}>Apply range</button>
      <div className="mt-3 border-t border-line pt-3">{L({ t: "Jump to day", v: "", f: (x) => { const day = parseIsoDay(x); if (day !== null && day >= full.from && day <= full.to) { actions.setRange({ from: day, to: day }); actions.set({ tab: "days" }); close(); } } })}</div>
    </motion.div>
  );
}

function Now({ view }: { view: View }) {
  const { t } = useClock(10), active = useApp((s) => s.active), names = useApp((s) => s.names), d = useApp((s) => s.dataset)!, range = useApp((s) => s.range);
  const m = active ? view.trace.at(t) : null;
  if (!m) return <p className="min-w-0 flex-1 truncate px-1.5 text-dim">{view.trace.empty ? "Nothing recorded in this period" : `Play ${rangeLabel(range.from, range.to)}`}</p>;
  const where = m.journey
    ? `${MODES[m.journey.mode].label}${m.journey.toCity ? (m.journey.fromCity === m.journey.toCity ? ` in ${m.journey.toCity}` : ` to ${m.journey.toCity}`) : ""}`
    : m.visit ? placeName(d.places[m.visit.placeKey], names) : "No record for this time";
  return (
    <p className="min-w-0 flex-1 truncate px-1.5"><span className="num font-medium">{fmtDay(localDay(t, m.off), { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(t, m.off)}</span><span className="ml-2 text-dim">{where}</span></p>
  );
}

function Scrubber({ view }: { view: View }) {
  const range = useApp((s) => s.range), active = useApp((s) => s.active), { t } = useClock(30);
  const el = useRef<HTMLDivElement>(null), [hover, setHover] = useState<number | null>(null);
  const { t0, t1 } = view.axis, days = range.to - range.from + 1;
  const { bars, max } = useMemo(() => {
    const N = days <= 5 ? days * 24 : days <= 130 ? days : 122, bars = new Array<number>(N).fill(0);
    for (const j of view.journeys) { const i = Math.floor(((j.start - t0) / (t1 - t0)) * N); if (i >= 0 && i < N) bars[i]++; }
    return { bars, max: Math.max(1, ...bars) };
  }, [view, days, t0, t1]);
  const at = (x: number) => { const r = el.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)); };
  const f = active ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : null;
  const ticks = useMemo(() => {
    const out: { f: number; l: string }[] = [];
    if (days > 400) for (let y = yearOfDay(range.from) + 1; y <= yearOfDay(range.to); y++) out.push({ f: (dayFromYMD(y, 0, 1) - range.from) / days, l: String(y) });
    else if (days > 45) for (let x = range.from; x <= range.to; x++) { if (new Date(x * DAY).getUTCDate() === 1) out.push({ f: (x - range.from) / days, l: MONTHS[monthOfDay(x)] }); }
    else if (days > 2) for (let x = range.from; x <= range.to; x += Math.ceil(days / 8)) out.push({ f: (x - range.from) / days, l: fmtDay(x, { day: "numeric", month: "short" }) });
    else for (let h = 0; h < days * 24; h += days * 4) out.push({ f: h / (days * 24), l: `${String(h % 24).padStart(2, "0")}:00` });
    return out;
  }, [days, range]);
  const lab = hover === null ? null : t0 + hover * (t1 - t0);
  const off = view.visits[0]?.startOff ?? view.journeys[0]?.startOff ?? 0;
  const step = (n: number) => actions.seek((active ? t : t0) + n);
  return (
    <div className="mb-2 mt-2.5 px-1.5">
      <div ref={el} role="slider" tabIndex={0} aria-label="Position in time" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((f ?? 0) * 100)} aria-valuetext={active ? fmtDay(localDay(t, off)) : "Not started"}
        className="group relative h-11 cursor-pointer touch-none select-none"
        onPointerDown={(e) => { if (view.trace.empty) return; e.currentTarget.setPointerCapture(e.pointerId); actions.pause(); actions.seek(t0 + at(e.clientX) * (t1 - t0)); }}
        onPointerMove={(e) => { const x = at(e.clientX); setHover(x); if (e.buttons && e.currentTarget.hasPointerCapture(e.pointerId)) actions.seek(t0 + x * (t1 - t0)); }}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => { const k = { ArrowRight: DAY, ArrowUp: DAY, ArrowLeft: -DAY, ArrowDown: -DAY, PageUp: 7 * DAY, PageDown: -7 * DAY }[e.key]; if (k) { e.preventDefault(); step(days <= 2 ? k / 24 : k); } else if (e.key === " ") { e.preventDefault(); if (useApp.getState().playing) actions.pause(); else actions.play(); } }}>
        <div className="flex h-full items-end gap-px">
          {bars.map((b, i) => <span key={i} className={`flex-1 rounded-t-[1px] ${f !== null && i / bars.length <= f ? "bg-white/75" : "bg-white/25"}`} style={{ height: b ? `${12 + (b / max) * 88}%` : 1 }} />)}
        </div>
        {hover !== null && <span className="pointer-events-none absolute inset-y-0 w-px bg-white/30" style={{ left: `${hover * 100}%` }} />}
        {f !== null && <span className="pointer-events-none absolute -bottom-0.5 -top-1 w-0.5 rounded bg-white" style={{ left: `calc(${f * 100}% - 1px)` }}><span className="absolute -left-[4px] -top-1 size-2.5 rounded-full bg-white" /></span>}
        {lab !== null && <span className="glass num pointer-events-none absolute -top-8 z-10 -translate-x-1/2 rounded-md px-2 py-0.5 text-[12px]" style={{ left: `${Math.max(6, Math.min(94, hover! * 100))}%` }}>{fmtDay(localDay(lab, off), { day: "numeric", month: "short", year: "numeric" })}{days <= 5 ? `, ${fmtTime(lab, off)}` : ""}</span>}
      </div>
      <div className="num relative mt-1 h-4 text-[11px] text-faint">{ticks.map((k) => <span key={k.l + k.f} className="absolute" style={{ left: `${k.f * 100}%` }}>{k.l}</span>)}</div>
    </div>
  );
}
