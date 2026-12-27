"use client";
import { AnimatePresence, motion } from "framer-motion";
import { ExternalLink, Pencil, Play, X } from "lucide-react";
import { useState } from "react";
import { MODES } from "@/lib/modes";
import { countryName, hasName, placeName, visitDays } from "@/lib/stats";
import { fmtDay, fmtDuration, fmtKm, fmtOffset, fmtTime } from "@/lib/time";
import type { Dataset, Journey } from "@/lib/types";
import { actions, useApp, useView } from "@/store/app";

export default function Detail() {
  const sel = useApp((s) => s.selected), d = useApp((s) => s.dataset), sidebar = useApp((s) => s.sidebar);
  const j = sel?.type === "journey" ? d?.journeys.find((x) => x.id === sel.id) : null;
  return (
    <AnimatePresence mode="popLayout">
      {sel && d && (
        <motion.section key={sel.type === "place" ? sel.key : sel.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} aria-label="Details"
          className={`glass absolute right-3 top-[68px] z-[25] flex max-h-[min(520px,calc(100vh-260px))] w-[310px] flex-col rounded-2xl p-4 max-[899px]:left-3 max-[899px]:w-auto max-[899px]:max-h-[42vh] ${sidebar ? "max-[899px]:!bottom-3 max-[899px]:!top-auto" : ""}`}>
          <button className="btn absolute right-2 top-2 !h-8 !px-2" aria-label="Close details" onClick={() => actions.select(null)}><X size={15} /></button>
          {sel.type === "place" ? <PlaceDetail d={d} k={sel.key} /> : j && <JourneyDetail j={j} />}
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function PlaceDetail({ d, k }: { d: Dataset; k: string }) {
  const names = useApp((s) => s.names), view = useView()!;
  const [edit, setEdit] = useState(false), [val, setVal] = useState(names[k] ?? "");
  const p = d.places[k], visits = view.visits.filter((v) => v.placeKey === k);
  const total = view.stats.places.find((x) => x.place.key === k);
  const q = new URLSearchParams({ api: "1", query: `${p.at[1]},${p.at[0]}`, ...(p.placeId && !d.isSample ? { query_place_id: p.placeId } : {}) });
  const save = () => { actions.rename(k, val); setEdit(false); };
  return (
    <>
      {edit ? (
        <form className="mr-8 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input autoFocus className="field min-w-0 flex-1" aria-label="Place name" placeholder="Name this place" value={val} maxLength={80} onChange={(e) => setVal(e.target.value)} />
          <button className="btn btn-solid">Save</button>
        </form>
      ) : (
        <h2 className="pr-9 text-[15px] font-medium leading-snug">{placeName(p, names)}</h2>
      )}
      <p className="mt-0.5 text-dim">{p.address ?? ([p.city && `Near ${p.city}`, p.country && countryName(p.country)].filter(Boolean).join(", ") || "City unknown")}</p>
      <p className="num text-[12px] text-faint">{p.at[1].toFixed(5)}, {p.at[0].toFixed(5)}</p>
      {!hasName(p, names) && !edit && <p className="mt-2 text-[12px] text-dim">Google’s export doesn’t include this place’s name.</p>}
      <div className="mt-3 flex gap-1.5">
        {!edit && <button className="btn border border-line" onClick={() => setEdit(true)}><Pencil size={13} />{names[k] ? "Rename" : "Name it"}</button>}
        <a className="btn border border-line" href={`https://www.google.com/maps/search/?${q}`} target="_blank" rel="noreferrer noopener" title="Opens Google Maps and shares this one location with Google">Look up in Google Maps<ExternalLink size={13} /></a>
      </div>
      {total && <p className="num mt-4 border-t border-line pt-3">{total.visits} {total.visits === 1 ? "visit" : "visits"}, {fmtDuration(total.ms)} in total</p>}
      <ul className="scroll -mr-2 mt-1 min-h-0 flex-1 pr-2">
        {[...visits].reverse().slice(0, 200).map((v) => {
          const [a, b] = visitDays(v);
          return <li key={v.id} className="num flex justify-between gap-3 py-1 text-dim"><span className="text-ink">{fmtDay(a)}</span><span>{fmtTime(v.start, v.startOff)} – {fmtTime(v.end, v.endOff)}{b > a ? ` +${b - a}d` : ""}</span></li>;
        })}
      </ul>
      {visits.length > 200 && <p className="pt-2 text-[12px] text-faint">Showing the latest 200. Narrow the dates to see others.</p>}
    </>
  );
}

function JourneyDetail({ j }: { j: Journey }) {
  const m = MODES[j.mode], [a, b] = visitDays(j), h = (j.end - j.start) / 36e5, zone = j.startOff !== j.endOff;
  return (
    <>
      <h2 className="flex items-center gap-2 pr-9 text-[15px] font-medium"><span className="h-1 w-5 rounded-full" style={{ background: m.color }} />{m.label}</h2>
      <p className="mt-0.5 text-dim">{j.fromCity && j.toCity ? (j.fromCity === j.toCity ? `Within ${j.toCity}` : `${j.fromCity} to ${j.toCity}`) : "City unknown"}</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-3 [&>dd]:num [&>dd]:text-right [&>dt]:text-dim">
        <dt>Date</dt><dd>{fmtDay(a, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</dd>
        <dt>Departed</dt><dd>{fmtTime(j.start, j.startOff)}{zone && ` ${fmtOffset(j.startOff)}`}</dd>
        <dt>Arrived</dt><dd>{fmtTime(j.end, j.endOff)}{zone && ` ${fmtOffset(j.endOff)}`}{b !== a ? ` (${fmtDay(b, { day: "numeric", month: "short" })})` : ""}</dd>
        <dt>Duration</dt><dd>{fmtDuration(j.end - j.start)}</dd>
        <dt>Distance</dt><dd>{j.distance === null ? "Not reliable" : fmtKm(j.distance)}</dd>
        {j.distance !== null && h > 0.02 && <><dt>Average speed</dt><dd>{Math.round(j.distance / 1000 / h)} km/h</dd></>}
      </dl>
      <p className="mt-3 text-[12px] text-faint empty:hidden">
        {j.distanceIssue === "implausible-speed" && "The recorded distance implies an impossible speed for this mode, so it isn’t counted. "}
        {j.distanceIssue === "conflict" && "The recorded distance contradicts the GPS trace, so it isn’t counted. "}
        {j.breaks.length > 0 && "The GPS trace contains an impossible jump, shown as a gap in the line. "}
        {j.distanceSource === "path" && "Distance measured along the GPS trace. "}
        {!j.hasPath && "Only the start and end were recorded, so the dashed line is not the actual route. "}
        {j.derived && "Worked out from raw GPS points, not labelled by Google."}
      </p>
      <button className="btn mt-3 border border-line" onClick={() => { actions.seek(j.start); actions.set({ speed: 3600 }); actions.play(); }}><Play size={13} />Play from here</button>
    </>
  );
}
