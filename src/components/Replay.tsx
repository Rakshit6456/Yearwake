"use client";
import { AnimatePresence, animate, motion } from "framer-motion";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MODES } from "@/lib/modes";
import { countryName, placeName } from "@/lib/stats";
import { fmtDay, fmtKm, localDay, MONTHS, MONTHS_LONG } from "@/lib/time";
import { actions, setClock, useApp, useView, type View } from "@/store/app";
import Brand from "./Brand";
import { useClock } from "./hooks";
import { director } from "./MapView.director";
import { Months } from "./Sidebar";

export default function Replay() {
  const r = useApp((s) => s.replay), view = useView();
  return (
    <AnimatePresence>
      {r && view && (
        <motion.div key={r.run} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} className="absolute inset-0 z-40">
          <AnimatePresence>{r.done ? <Finale key="end" view={view} /> : <Film key="film" view={view} />}</AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Film({ view }: { view: View }) {
  const r = useApp((s) => s.replay)!, d = useApp((s) => s.dataset)!, { t, film } = useClock(15);
  const [ui, setUi] = useState(true), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = () => { setUi(true); clearTimeout(timer.current); timer.current = setTimeout(() => setUi(false), 2500); };
  useEffect(() => { wake(); return () => clearTimeout(timer.current); }, []);
  const dir = director.current, m = view.trace.at(t);
  if (!dir || !m) return null;
  const mi = dir.monthAt(film), month = dir.months[mi], sinceMonth = film - month.at, cap = dir.captionAt(film);
  const opening = film < 2.5, showMonth = !opening && sinceMonth < (mi ? 2.2 : 4.5) && !cap;
  const day = localDay(t, m.off), p = m.visit ? d.places[m.visit.placeKey] : null;
  const city = m.journey ? m.journey.toCity ?? m.journey.fromCity : p ? p.city : view.trace.journeys[view.trace.journeyIndex(t)]?.toCity;
  const country = p?.country;
  const line = m.journey ? `${MODES[m.journey.mode].label}${m.journey.fromCity && m.journey.toCity && m.journey.fromCity !== m.journey.toCity ? ` from ${m.journey.fromCity}` : ""}${m.journey.distance ? `, ${fmtKm(m.journey.distance)}` : ""}` : country ? countryName(country) : "";
  const bar = "absolute inset-x-0 z-10 bg-black";
  const showUi = ui || r.paused;
  return (
    <motion.div exit={{ opacity: 0 }} className={`absolute inset-0 ${showUi ? "" : "cursor-none"}`} onPointerMove={wake} onPointerDown={wake}>
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgb(0 0 0 / .5))" }} />
      <motion.div className={`${bar} top-0`} initial={{ height: 0 }} animate={{ height: "7vh" }} transition={{ duration: 0.9, ease: "easeInOut" }} />
      <motion.div className={`${bar} bottom-0`} initial={{ height: 0 }} animate={{ height: "7vh" }} transition={{ duration: 0.9, ease: "easeInOut" }} />

      <Brand className="absolute left-[5vw] top-0 z-20 h-[7vh] text-[15px] text-white/85" />

      <AnimatePresence mode="wait">
        {opening ? (
          <Title key="open" big={String(r.year)} small={d.isSample ? "A fictional sample year" : "Your year, as it was recorded"} />
        ) : cap ? <Title key={cap.title + cap.at} big={cap.title} small={cap.sub} />
          : showMonth ? <Title key={month.month + "m"} big={MONTHS_LONG[month.month]} /> : null}
      </AnimatePresence>

      <div className="absolute inset-x-[5vw] bottom-[calc(7vh+22px)] z-10 flex items-end justify-between gap-6 [text-shadow:0_1px_14px_rgb(0_0_0/.9)]">
        <div className="min-w-0">
          <p className="num text-[15px] text-white/75">{fmtDay(day, { weekday: "long", day: "numeric", month: "long" })}</p>
          <p className="truncate text-[clamp(24px,3.6vw,44px)] font-medium leading-tight tracking-[-0.025em]">{city ?? "Between places"}</p>
          <p className="flex h-6 items-center gap-2 text-[15px] text-white/75">{m.journey && <span className="h-1 w-5 shrink-0 rounded-full" style={{ background: MODES[m.journey.mode].color }} />}<span className="truncate">{line}</span></p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num text-[clamp(20px,2.4vw,30px)] font-medium tracking-[-0.02em]">{Math.round(view.trace.metresAt(t) / 1000).toLocaleString("en-US")} km</p>
          <p className="num text-white/75">{(view.trace.journeyIndex(t) + 1).toLocaleString("en-US")} journeys</p>
        </div>
      </div>

      <div className="absolute inset-x-[5vw] bottom-0 z-20 flex h-[7vh] items-center gap-3">
        <div className="flex flex-1 gap-[3px]">
          {dir.months.map((x, i) => {
            const end = dir.months[i + 1]?.at ?? dir.duration, f = Math.max(0, Math.min(1, (film - x.at) / (end - x.at)));
            return (
              <button key={i} aria-label={`Jump to ${MONTHS_LONG[x.month]}`} className="group flex-1 py-2" onClick={() => setClock(dir.timeAt(x.at), x.at)}>
                <span className="block h-[2px] overflow-hidden rounded bg-white/20 group-hover:bg-white/40"><span className="block h-full bg-white" style={{ width: `${f * 100}%` }} /></span>
                <span className={`mt-1 block text-[11px] leading-none max-[640px]:hidden ${i === mi ? "text-white" : "text-white/55"}`}>{MONTHS[x.month]}</span>
              </button>
            );
          })}
        </div>
        <div className={`flex transition-opacity duration-300 ${showUi ? "opacity-100" : "opacity-0 focus-within:opacity-100"}`}>
          <select aria-label="Film length" className="field !h-8 !border-0 !bg-transparent text-dim" value={r.seconds} onChange={(e) => actions.startReplay(+e.target.value)}><option value={60}>1 min</option><option value={120}>2 min</option><option value={240}>4 min</option></select>
          <button className="btn !px-2" aria-label={r.paused ? "Play" : "Pause"} onClick={() => actions.patchReplay({ paused: !r.paused })}>{r.paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}</button>
          <button className="btn !px-2" aria-label="Close replay" onClick={actions.endReplay}><X size={17} /></button>
        </div>
      </div>
    </motion.div>
  );
}

function Title({ big, small }: { big: string; small?: string }) {
  return (
    <motion.div style={{ backgroundImage: "radial-gradient(closest-side, rgb(8 9 10 / .75), transparent)" }} className="pointer-events-none absolute inset-x-6 top-[16%] z-10 py-[8vh] text-center [text-shadow:0_2px_30px_rgb(0_0_0/.9)]" initial={{ opacity: 0, y: 14, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, filter: "blur(8px)" }} transition={{ duration: 0.45, ease: "easeOut" }}>
      <p className="num text-[clamp(44px,9vw,112px)] font-medium leading-none tracking-[-0.045em]">{big}</p>
      {small && <p className="mt-3 text-[clamp(15px,1.6vw,20px)] text-white/80">{small}</p>}
    </motion.div>
  );
}

function Count({ to }: { to: number }) {
  const [v, set] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return set(to);
    const c = animate(0, to, { duration: 1.8, ease: [0.16, 1, 0.3, 1], onUpdate: (x) => set(Math.round(x)) });
    return () => c.stop();
  }, [to]);
  return <>{v.toLocaleString("en-US")}</>;
}

function Finale({ view }: { view: View }) {
  const r = useApp((s) => s.replay)!, d = useApp((s) => s.dataset)!, names = useApp((s) => s.names), s = view.stats;
  const facts: [number, string][] = [[s.places.length, "places"], [s.journeys, "journeys"], [s.cities.length, s.cities.length === 1 ? "city" : "cities"], [s.countries.length, s.countries.length === 1 ? "country" : "countries"]];
  const top = Math.max(1, ...s.modes.map((m) => m.distance));
  const first = Math.min(...[view.visits[0], view.journeys[0]].filter(Boolean).map((e) => localDay(e.start, e.startOff)));
  const last = Math.max(...[...view.visits, ...view.journeys].map((e) => localDay(e.end, e.endOff)));
  const rise = (i: number) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.5 + i * 0.14, duration: 0.7, ease: [0.16, 1, 0.3, 1] as const } });
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }} className="scroll absolute inset-0 bg-[#08090a]/80 backdrop-blur-[3px]">
      <Brand className="absolute left-[5vw] top-0 z-10 h-[7vh] text-[15px] text-white/85" />
      <button className="btn fixed right-4 top-4 z-10 !px-2" aria-label="Close replay" onClick={actions.endReplay}><X size={18} /></button>
      <div className="mx-auto flex min-h-full max-w-[920px] flex-col justify-center px-6 py-14">
        <motion.p {...rise(0)} className={`text-[15px] ${d.isSample ? "text-sample" : "text-dim"}`}>{d.isSample ? "Fictional sample year, " : "Recorded "}{fmtDay(Math.max(first, view.stats.months.length ? Date.UTC(r.year, 0, 1) / 864e5 : first), { day: "numeric", month: "long" })} to {fmtDay(Math.min(last, Date.UTC(r.year, 11, 31) / 864e5), { day: "numeric", month: "long", year: "numeric" })}</motion.p>
        {s.distance !== null && <motion.p {...rise(1)} className="num mt-1 text-[clamp(52px,10vw,116px)] font-medium leading-none tracking-[-0.05em]"><Count to={Math.round(s.distance / 1000)} /><span className="ml-3 text-[0.3em] tracking-[-0.02em] text-dim">km travelled</span></motion.p>}
        <motion.div {...rise(2)} className="mt-7 flex flex-wrap gap-x-10 gap-y-3 border-b border-line pb-7">
          {facts.map(([v, l]) => <p key={l} className="text-[15px] text-dim"><span className="num mr-1.5 text-[24px] font-medium tracking-[-0.02em] text-ink"><Count to={v} /></span>{l}</p>)}
        </motion.div>
        <div className="mt-7 grid gap-x-12 gap-y-8 min-[760px]:grid-cols-2">
          <motion.section {...rise(3)}><h2 className="mb-2 text-[15px] font-medium">How you got around</h2>
            <ul className="space-y-2">{s.modes.slice(0, 6).map((m) => <li key={m.mode}><span className="flex justify-between"><span>{MODES[m.mode].label}</span><span className="num text-dim">{fmtKm(m.distance)}</span></span><span className="mt-1 block h-1 rounded-r" style={{ width: `${Math.max(1, (m.distance / top) * 100)}%`, background: MODES[m.mode].color }} /></li>)}</ul></motion.section>
          <motion.section {...rise(4)}>
            <h2 className="mb-2 text-[15px] font-medium">{s.activeMonth ? `${MONTHS_LONG[s.activeMonth.month]} was your busiest month` : "Journeys by month"}</h2>{s.months.length > 0 && <Months v={view} tall />}
          </motion.section>
          <motion.section {...rise(5)}><h2 className="mb-1.5 text-[15px] font-medium">Most visited</h2>
            <ol>{s.places.slice(0, 5).map((p) => <li key={p.place.key} className="flex justify-between gap-4 py-1"><span className="truncate">{placeName(p.place, names)}</span><span className="num shrink-0 text-dim">{p.visits} visits</span></li>)}</ol></motion.section>
          <motion.section {...rise(6)}><h2 className="mb-1.5 text-[15px] font-medium">Where you went</h2>
            <p className="leading-relaxed text-dim">{s.cities.slice(0, 14).map((c) => c.name).join(", ") || "No cities could be matched."}</p>
            {s.longest && <p className="mt-3 text-dim">Longest journey: <span className="num text-ink">{fmtKm(s.longest.distance!)}</span>{s.longest.fromCity && s.longest.toCity && s.longest.fromCity !== s.longest.toCity ? `, ${s.longest.fromCity} to ${s.longest.toCity}` : ""} on {fmtDay(localDay(s.longest.start, s.longest.startOff), { day: "numeric", month: "long" })}</p>}
          </motion.section>
        </div>
        <motion.div {...rise(7)} className="mt-9 flex gap-2"><button className="btn btn-solid !h-10 !px-4" onClick={actions.endReplay}>Explore the map</button><button className="btn !h-10 border border-line !px-4" onClick={() => actions.startReplay(r.seconds)}><RotateCcw size={14} />Watch again</button></motion.div>
      </div>
    </motion.div>
  );
}
