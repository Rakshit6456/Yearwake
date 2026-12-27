"use client";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { actions, useApp } from "@/store/app";
import Detail from "./Detail";
import Import from "./Import";
import MapControls from "./MapControls";
import Replay from "./Replay";
import Sidebar from "./Sidebar";
import Timeline from "./Timeline";

const MapView = dynamic(() => import("./MapView"), { ssr: false });

export default function App() {
  const status = useApp((s) => s.status), replay = useApp((s) => !!s.replay);
  const warnings = useApp((s) => s.warnings), mapNotice = useApp((s) => s.mapNotice);
  useEffect(() => { actions.boot(); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const s = useApp.getState();
      if (s.status !== "ready" || (e.target as HTMLElement).closest?.("input,select,textarea,[role=slider]")) return;
      if (e.key === " " && !(e.target as HTMLElement).closest?.("button")) {
        e.preventDefault();
        if (s.replay) { if (!s.replay.done) actions.patchReplay({ paused: !s.replay.paused }); }
        else if (s.playing) actions.pause();
        else actions.play();
      } else if (e.key === "Escape") {
        if (s.replay) actions.endReplay();
        else if (s.selected) actions.select(null);
        else if (s.active) actions.exitPlayhead();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const notes = [...warnings, ...(mapNotice ? [mapNotice] : [])];
  return (
    <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 380, damping: 38 }}>
      <main className="fixed inset-0 overflow-hidden bg-bg">
        {status === "ready" ? (
          <>
            <MapView />
            <AnimatePresence>
              {!replay && (
                <motion.div key="chrome" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">
                  <Sidebar /><MapControls /><Detail /><Timeline />
                </motion.div>
              )}
            </AnimatePresence>
            <Replay />
            <AnimatePresence>
              {!replay && notes.length > 0 && (
                <motion.div role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                  className="glass absolute left-1/2 top-16 z-30 flex max-w-[min(440px,90vw)] -translate-x-1/2 items-start gap-2 rounded-xl py-2 pl-3.5 pr-1.5 text-dim min-[900px]:top-3">
                  <div className="py-1">{notes.map((w) => <p key={w}>{w}</p>)}</div>
                  <button className="btn !h-7 !px-1.5" aria-label="Dismiss" onClick={() => actions.set({ warnings: [], mapNotice: null })}><X size={14} /></button>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        ) : status !== "boot" && <Import />}
      </main>
    </MotionConfig>
  );
}
