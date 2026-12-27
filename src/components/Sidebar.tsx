"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { MODES } from "@/lib/modes";
import { countryName, placeName, visitDays } from "@/lib/stats";
import { DAY, fmtDay, fmtDuration, fmtKm, fmtTime, isoDay, localDay, MONTHS, MONTHS_LONG, parseIsoDay } from "@/lib/time";
import type { Event } from "@/lib/types";
import { actions, useApp, useView, type Tab, type View } from "@/store/app";
import Brand from "./Brand";

const n = (x: number) => x.toLocaleString("en-US");

export function rangeLabel(from: number, to: number) {
  const a = isoDay(from), b = isoDay(to);
  if (from === to) return fmtDay(from, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  if (a.slice(0, 4) === b.slice(0, 4)) {
    if (a.endsWith("01-01") && b.endsWith("12-31")) return a.slice(0, 4);
    const lastOfMonth = isoDay(to + 1).endsWith("-01");
    if (a.slice(0, 7) === b.slice(0, 7) && a.endsWith("-01") && lastOfMonth) return fmtDay(from, { month: "long", year: "numeric" });
  }
  return `${fmtDay(from, a.slice(0, 4) === b.slice(0, 4) ? { day: "numeric", month: "short" } : undefined)} – ${fmtDay(to)}`;
}

export default function Sidebar() {
  const open = useApp((s) => s.sidebar), tab = useApp((s) => s.tab), range = useApp((s) => s.range);
  const sample = useApp((s) => !!s.dataset?.isSample);
  const view = useView();
  if (!view) return null;
  return (
    <>
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside key="side" initial={{ x: -380, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -380, opacity: 0 }}
            className="glass absolute bottom-3 left-3 top-3 z-20 flex w-[340px] max-w-[calc(100vw-24px)] flex-col rounded-2xl">
            <header className="flex items-start gap-2 px-4 pb-2 pt-3.5">
              <div className="min-w-0 flex-1">
                <Brand className="mb-2 text-dim" />
                <h1 className="truncate text-[17px] font-medium tracking-[-0.01em]">{rangeLabel(range.from, range.to)}</h1>
                {sample
                  ? <p className="font-medium text-sample">Sample data, not your timeline</p>
                  : <p className="text-dim">{n(view.stats.daysRecorded)} {view.stats.daysRecorded === 1 ? "day" : "days"} with recorded activity</p>}
              </div>
              <button className="btn !px-2" aria-label="Collapse sidebar" onClick={() => actions.set({ sidebar: false })}><PanelLeftClose size={16} /></button>
            </header>
            <div role="tablist" className="mx-3 mb-1 flex gap-1 border-b border-line pb-2">
              {(["overview", "places", "days"] as Tab[]).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className="btn !h-8 flex-1 capitalize" onClick={() => actions.set({ tab: t })}>{t}</button>
              ))}
            </div>
            <div className="scroll min-h-0 flex-1 px-4 pb-5 pt-2" role="tabpanel">
              {tab === "overview" ? <Overview v={view} /> : tab === "places" ? <Places v={view} /> : <Days />}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      {!open && (
        <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass absolute left-3 top-3 z-10 flex h-11 items-center gap-2.5 rounded-xl px-3.5" onClick={() => actions.set({ sidebar: true })} aria-label="Open sidebar">
          <PanelLeftOpen size={16} className="text-dim" /><span className="font-medium">{rangeLabel(range.from, range.to)}</span>
          {sample && <span className="text-sample">Sample</span>}
        </motion.button>
      )}
    </>
  );
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return <section className="mt-6"><h2 className="mb-2 font-medium">{title}</h2>{children}{note && <p className="mt-2 text-[12px] text-faint">{note}</p>}</section>;
}

function Overview({ v }: { v: View }) {
  const { stats: s } = v;
  const hidden = useApp((x) => x.hidden), names = useApp((x) => x.names);
  if (!s.visits && !s.journeys) return <p className="mt-6 text-dim">Nothing was recorded in this period. Choose another month or year.</p>;
  const maxKm = Math.max(1, ...s.modes.map((m) => m.distance)), maxDays = Math.max(1, ...s.cities.map((c) => c.days));
  return (
    <>
      <div className="flex items-baseline gap-2 pt-2">
        <span className="num text-[34px] font-medium leading-none tracking-[-0.03em]">{s.distance === null ? "—" : n(Math.round(s.distance / 1000))}</span>
        <span className="text-[15px] text-dim">km travelled</span>
      </div>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 [&>dd]:num [&>dd]:text-right [&>dt]:text-dim">
        <dt>Places visited</dt><dd>{n(s.places.length)}</dd>
        <dt>Journeys</dt><dd>{n(s.journeys)}</dd>
        <dt>Cities</dt><dd>{n(s.cities.length)}</dd>
        <dt>Countries</dt><dd>{n(s.countries.length)}</dd>
        {s.activeMonth && s.months.length > 1 && <><dt>Most active month</dt><dd>{MONTHS_LONG[s.activeMonth.month]}{new Set(s.months.map((m) => m.year)).size > 1 ? ` ${s.activeMonth.year}` : ""}</dd></>}
      </dl>
      {s.distanceExcluded > 0 && <p className="mt-2 text-[12px] text-faint">Distance leaves out {n(s.distanceExcluded)} {s.distanceExcluded === 1 ? "journey" : "journeys"} whose recorded figure is missing, impossible or contradicts the GPS trace.</p>}

      {s.modes.length > 0 && (
        <Section title="How you got around" note="Select a mode to hide or show it on the map.">
          <ul className="-mx-2">
            {s.modes.map((m) => {
              const off = hidden.includes(m.mode), M = MODES[m.mode];
              return (
                <li key={m.mode}>
                  <button aria-pressed={!off} onClick={() => actions.toggleMode(m.mode)} title={`${n(m.count)} journeys, ${fmtDuration(m.ms)}`}
                    className={`w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-fill ${off ? "opacity-40" : ""}`}>
                    <span className="flex justify-between"><span>{M.label} <span className="num text-faint">{n(m.count)}</span></span><span className="num text-dim">{fmtKm(m.distance)}</span></span>
                    <span className="mt-1 block h-1 rounded-r bg-white/5"><motion.span className="block h-1 rounded-r" initial={{ width: 0 }} animate={{ width: `${(m.distance / maxKm) * 100}%` }} transition={{ duration: 0.6, ease: "easeOut" }} style={{ background: M.color, minWidth: 2 }} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {s.months.length > 1 && <Section title="Journeys by month"><Months v={v} /></Section>}
      <Section title="Most visited">
        <ol className="-mx-2">
          {s.places.slice(0, 5).map((p) => (
            <li key={p.place.key}><button className="flex w-full justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-fill" onClick={() => actions.select({ type: "place", key: p.place.key }, true)}>
              <span className="truncate">{placeName(p.place, names)}</span><span className="num shrink-0 text-dim">{n(p.visits)} {p.visits === 1 ? "visit" : "visits"}</span></button></li>
          ))}
        </ol>
      </Section>
      {s.cities.length > 0 && (
        <Section title="Cities and countries" note="Matched offline to the nearest city, so places near a boundary can land in the neighbouring one. Only recorded stops count.">
          {s.countries.map((c) => (
            <div key={c.code} className="mb-3">
              <p className="mb-1 text-dim">{countryName(c.code)}</p>
              <ul className="space-y-1">
                {s.cities.filter((x) => x.country === c.code).slice(0, 12).map((x) => (
                  <li key={x.name} className="grid grid-cols-[1fr_64px_52px] items-center gap-2"><span className="truncate">{x.name}</span>
                    <span className="h-1 rounded-r bg-[#338ced]" style={{ width: `${Math.max(3, (x.days / maxDays) * 100)}%` }} /><span className="num text-right text-dim">{x.days} {x.days === 1 ? "day" : "days"}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

export function Months({ v, tall }: { v: View; tall?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const ms = v.stats.months.slice(-48), max = Math.max(1, ...ms.map((m) => m.journeys));
  const h = hover === null ? null : ms[hover];
  return (
    <div onMouseLeave={() => setHover(null)}>
      <div className={`flex items-end gap-[2px] ${tall ? "h-24" : "h-16"}`}>
        {ms.map((m, i) => (
          <button key={m.key} aria-label={`${MONTHS_LONG[m.month]} ${m.year}: ${m.journeys} journeys, ${fmtKm(m.distance)}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
            onClick={() => { const from = Date.UTC(m.year, m.month, 1) / DAY; actions.endReplay(); actions.setRange({ from, to: Date.UTC(m.year, m.month + 1, 0) / DAY }); }}
            className="flex h-full flex-1 items-end">
            <motion.span className={`block w-full rounded-t transition-colors ${hover === i ? "bg-[#84b9f3]" : "bg-[#338ced]"}`} initial={{ height: 0 }} animate={{ height: `${(m.journeys / max) * 100}%` }} transition={{ delay: i * 0.02, duration: 0.5, ease: "easeOut" }} />
          </button>
        ))}
      </div>
      <p className="num mt-1.5 h-5 text-[12px] text-dim">
        {h ? `${MONTHS[h.month]} ${h.year}: ${n(h.journeys)} journeys, ${fmtKm(h.distance)}` : <span className="flex justify-between"><span>{MONTHS[ms[0].month]} {ms[0].year}</span><span>{MONTHS[ms.at(-1)!.month]} {ms.at(-1)!.year}</span></span>}
      </p>
    </div>
  );
}

function Places({ v }: { v: View }) {
  const names = useApp((s) => s.names), [q, setQ] = useState(""), [lim, setLim] = useState(60);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return v.stats.places.filter((p) => !k || `${placeName(p.place, names)} ${p.place.city ?? ""} ${p.place.address ?? ""}`.toLowerCase().includes(k));
  }, [v, q, names]);
  const unnamed = v.stats.places.filter((p) => placeName(p.place, names).startsWith("Unnamed")).length;
  return (
    <>
      <label className="relative mt-1 block"><Search size={14} className="absolute left-2.5 top-[9px] text-faint" />
        <input className="field w-full !pl-8" placeholder="Search places or cities" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {unnamed > 0 && <p className="mt-2.5 text-[12px] text-faint">{n(unnamed)} places have no name in Google’s export. Select one to look it up or name it yourself.</p>}
      <ul className="-mx-2 mt-2">
        {list.slice(0, lim).map((p) => (
          <li key={p.place.key}><button className="w-full rounded-lg px-2 py-2 text-left hover:bg-fill" onClick={() => actions.select({ type: "place", key: p.place.key }, true)}>
            <span className="flex justify-between gap-3"><span className="truncate">{placeName(p.place, names)}</span><span className="num shrink-0 text-dim">{n(p.visits)}×</span></span>
            <span className="num block text-[12px] text-faint">{fmtDuration(p.ms)} in total, last on {fmtDay(visitDays(p.last)[0])}</span></button></li>
        ))}
      </ul>
      {!list.length && <p className="mt-4 text-dim">No places match.</p>}
      {list.length > lim && <button className="btn w-full" onClick={() => setLim(lim + 100)}>Show more</button>}
    </>
  );
}

function Days() {
  const d = useApp((s) => s.dataset)!, range = useApp((s) => s.range), names = useApp((s) => s.names);
  const byDay = useMemo(() => {
    const m = new Map<number, Event[]>();
    for (const e of [...d.visits, ...d.journeys]) {
      const [a, b] = visitDays(e);
      for (let x = a; x <= (e.kind === "visit" ? b : a); x++) { const l = m.get(x); if (l) l.push(e); else m.set(x, [e]); }
    }
    for (const l of m.values()) l.sort((a, b) => a.start - b.start);
    return { m, days: [...m.keys()].sort((a, b) => a - b) };
  }, [d]);
  const inside = byDay.days.filter((x) => x >= range.from && x <= range.to);
  const day = range.from === range.to ? range.from : inside.at(-1) ?? range.to;
  const go = (x: number | undefined) => x !== undefined && actions.setRange({ from: x, to: x });
  const list = byDay.m.get(day) ?? [];
  const isRange = range.from !== range.to;
  return (
    <>
      <div className="mt-1 flex items-center gap-1.5">
        <button className="btn !px-2" aria-label="Previous recorded day" disabled={day <= byDay.days[0]} onClick={() => go(byDay.days.filter((x) => x < day).at(-1))}><ChevronLeft size={16} /></button>
        <input type="date" aria-label="Jump to day" className="field num min-w-0 flex-1" value={isoDay(day)} min={isoDay(byDay.days[0])} max={isoDay(byDay.days.at(-1)!)} onChange={(e) => { const x = parseIsoDay(e.target.value); if (x !== null && x >= byDay.days[0] && x <= byDay.days.at(-1)!) go(x); }} />
        <button className="btn !px-2" aria-label="Next recorded day" disabled={day >= byDay.days.at(-1)!} onClick={() => go(byDay.days.find((x) => x > day))}><ChevronRight size={16} /></button>
      </div>
      {isRange && <button className="btn mt-2 w-full border border-line" onClick={() => go(day)}>Show only this day on the map</button>}
      <h2 className="mt-4 font-medium">{fmtDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h2>
      {!list.length && <p className="mt-2 text-dim">Nothing was recorded on this day.</p>}
      <ol className="mt-2 border-l border-line">
        {list.map((e) => {
          const j = e.kind === "journey";
          const before = localDay(e.start, e.startOff) < day, after = localDay(e.end, e.endOff) > day;
          return (
            <li key={e.id} className="relative pl-4">
              <span className={`absolute -left-[4.5px] top-[13px] size-2 ${j ? "rounded-[2px]" : "rounded-full"}`} style={{ background: j ? MODES[e.mode].color : "#f0f1f3" }} />
              <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-fill" onClick={() => actions.select(j ? { type: "journey", id: e.id } : { type: "place", key: e.placeKey }, true)}>
                <span className="block truncate">{j ? `${MODES[e.mode].label}${e.distance !== null ? `, ${fmtKm(e.distance)}` : ""}` : placeName(d.places[e.placeKey], names)}</span>
                <span className="num text-[12px] text-faint">{before ? "Since earlier" : fmtTime(e.start, e.startOff)} – {after ? "next day" : fmtTime(e.end, e.endOff)}, {fmtDuration(e.end - e.start)}{!j && e.level > 0 ? ", within the stop above" : ""}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
