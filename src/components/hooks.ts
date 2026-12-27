"use client";
import { useEffect, useState } from "react";
import { clock } from "@/store/app";

/** Re-renders at most `hz` times a second while the playhead moves. */
export function useClock(hz = 12) {
  const [v, setV] = useState({ t: clock.t, film: clock.film });
  useEffect(() => {
    let last = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const push = () => { timer = undefined; last = performance.now(); setV({ t: clock.t, film: clock.film }); };
    const f = () => {
      if (timer) return;
      const wait = 1000 / hz - (performance.now() - last);
      if (wait <= 0) push();
      else timer = setTimeout(push, wait);
    };
    push();
    clock.subs.add(f);
    return () => { clock.subs.delete(f); clearTimeout(timer); };
  }, [hz]);
  return v;
}
