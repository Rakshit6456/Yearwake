"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Database, Flame, MapPin, Moon, Route, Sun } from "lucide-react";
import { useState } from "react";
import { actions, useApp } from "@/store/app";

const FORMAT = { android: "Android Timeline export", ios: "iPhone Timeline export", takeout: "Google Takeout history", records: "Google Takeout raw GPS log" };

export default function MapControls() {
  const { layers, mapStyle, dataset: d, remember, sidebar } = useApp();
  const [menu, setMenu] = useState(false), [sure, setSure] = useState(false);
  if (!d) return null;
  const tog = (k: keyof typeof layers) => actions.set({ layers: { ...layers, [k]: !layers[k] } });
  const B = ({ k, icon: I, label }: { k: keyof typeof layers; icon: typeof Route; label: string }) => (
    <button className="btn !px-2.5" aria-pressed={layers[k]} onClick={() => tog(k)} title={`${layers[k] ? "Hide" : "Show"} ${label.toLowerCase()}`} aria-label={label}><I size={15} /><span className="hidden min-[1100px]:inline">{label}</span></button>
  );
  return (
    <div className={`absolute right-3 top-3 z-10 ${sidebar ? "max-[899px]:hidden" : ""}`}>
      <div className="glass flex items-center gap-0.5 rounded-xl p-1.5">
        <B k="routes" icon={Route} label="Routes" /><B k="places" icon={MapPin} label="Places" /><B k="heat" icon={Flame} label="Heatmap" />
        <span className="mx-1 h-5 w-px bg-line" />
        <button className="btn !px-2.5" onClick={() => actions.set({ mapStyle: mapStyle === "dark" ? "light" : "dark" })} aria-label={mapStyle === "dark" ? "Switch to standard map" : "Switch to dark map"} title={mapStyle === "dark" ? "Standard map" : "Dark map"}>{mapStyle === "dark" ? <Sun size={15} /> : <Moon size={15} />}</button>
        <button className="btn !px-2.5" aria-expanded={menu} aria-label="Your data" title="Your data" onClick={() => { setMenu(!menu); setSure(false); }}><Database size={15} /></button>
      </div>
      <AnimatePresence>
        {menu && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="glass absolute right-0 z-30 mt-2 w-[290px] rounded-xl p-4">
            <p className="truncate font-medium" title={d.fileNames.join(", ")}>{d.fileNames.length > 1 ? `${d.fileNames.length} files` : d.fileNames[0]}</p>
            <p className={d.isSample ? "text-sample" : "text-dim"}>{d.isSample ? "Fictional sample data" : d.formats.map((f) => FORMAT[f]).join(", ")}</p>
            <p className="num mt-1 text-dim">{d.visits.length.toLocaleString("en-US")} visits, {d.journeys.length.toLocaleString("en-US")} journeys</p>
            {!d.isSample && (
              <label className="mt-3 flex cursor-pointer items-start gap-2 border-t border-line pt-3">
                <input type="checkbox" className="mt-0.5 accent-white" checked={remember} onChange={(e) => actions.setRemember(e.target.checked)} />
                <span>Keep a copy in this browser<span className="block text-[12px] text-faint">Off means the data disappears when you close the tab.</span></span>
              </label>
            )}
            <div className="mt-3 border-t border-line pt-3">
              {sure ? (
                <>
                  <p className="text-dim">{d.isSample ? "Close the sample and open another file?" : "This removes the loaded timeline, any saved copy and your place names from this browser. Your original file is not touched."}</p>
                  <div className="mt-2 flex gap-2"><button className="btn btn-solid flex-1" onClick={actions.clearAll}>Clear data</button><button className="btn flex-1 border border-line" onClick={() => setSure(false)}>Keep</button></div>
                </>
              ) : <button className="btn w-full border border-line" onClick={() => setSure(true)}>{d.isSample ? "Close sample" : "Clear data"}</button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
