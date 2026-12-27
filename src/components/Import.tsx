"use client";
import { motion } from "framer-motion";
import { FileJson, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { actions, useApp } from "@/store/app";
import Brand from "./Brand";
import ExportGuide from "./ExportGuide";

export default function Import() {
  const { status, progress, error } = useApp();
  const [over, setOver] = useState(false), [remember, setRemember] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = status === "loading";
  const take = (l: FileList | null) => { if (l?.length && !busy) actions.importFiles([...l], { remember }); };
  return (
    <div className="scroll absolute inset-0"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      <svg aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" fill="none">
        <motion.path d="M-40 640 C 120 600 150 470 270 480 S 380 700 520 690 S 700 610 760 640 S 930 760 1010 600 S 960 330 1060 240 S 1190 190 1260 90"
          stroke="rgb(255 255 255 / .14)" strokeWidth="1.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 5, ease: "easeInOut" }} />
        {[[270, 480], [520, 690], [1010, 600], [1060, 240]].map(([x, y], i) => (
          <motion.circle key={x} cx={x} cy={y} r="4" fill="#0b0c0e" stroke="rgb(255 255 255 / .5)" strokeWidth="1.5" initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.9 + i * 0.9 }} />
        ))}
      </svg>
      <div className="relative mx-auto flex min-h-full max-w-[560px] bg-bg flex-col justify-center px-5 py-12">
        <Brand className="mb-8 text-[15px]" />
        <h1 className="text-[28px] font-medium leading-tight tracking-[-0.02em]">See where your year went</h1>
        <p className="mt-2 max-w-[46ch] text-[15px] text-dim">Open your Google Maps Timeline export to explore every place and journey, then replay the year as a film.</p>

        <button disabled={busy} onClick={() => input.current?.click()}
          className={`mt-7 flex min-h-[176px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed bg-[#101114]/80 px-6 text-center !opacity-100 transition-colors ${over ? "border-white/60 bg-white/10" : "border-white/20 hover:border-white/35"}`}>
          {busy ? <LoaderCircle size={22} className="mb-2 animate-spin text-dim" /> : <FileJson size={22} strokeWidth={1.5} className="mb-2 text-dim" />}
          <span className="text-[15px] font-medium" role="status">{busy ? progress : over ? "Drop to open" : "Drop your Timeline JSON here"}</span>
          {!busy && <span className="text-dim">or choose a file. You can select several at once.</span>}
        </button>
        <input ref={input} type="file" accept=".json,application/json,.zip" multiple hidden aria-label="Timeline JSON file" onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        {error && <p role="alert" className="mt-3 rounded-lg border border-[#eb6263]/40 bg-[#eb6263]/10 px-3 py-2 text-[#ffb4b4]">{error}</p>}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-2 text-dim">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-white" />
            Keep a copy in this browser for next time
          </label>
          <button className="btn border border-line" disabled={busy} onClick={actions.loadSample}>Explore sample data</button>
        </div>

        <div className="mt-8 space-y-5 border-t border-line pt-5 text-dim">
          <ExportGuide />
          <p className="border-t border-line pt-5"><span className="text-ink">Your file stays on this device.</span> It is read inside this tab and never uploaded. The background map comes from OpenFreeMap, whose server can see which map areas you look at, but not your timeline.</p>
        </div>
      </div>
    </div>
  );
}
